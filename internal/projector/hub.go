// Package projector streams classroom display events (scene / play / timer...) from the
// teacher's control window to the separate TV / projector window over a loopback-only SSE channel.
package projector

import (
	"fmt"
	"net"
	"net/http"
	"strings"
	"sync"
	"time"
)

// Hub is a tiny loopback Server-Sent-Events broadcaster with last-state replay,
// so a projector window that connects a moment late still shows the current scene.
type Hub struct {
	mu           sync.Mutex
	srv          *http.Server
	port         int
	clients      map[chan string]struct{}
	lastScene    string
	lastPlay     string
	lastPlayAt   time.Time
	lastOverlay  string
	lastTimer    string
	lastBlackout bool
}

// New creates an idle hub (no listener until Start).
func New() *Hub {
	return &Hub{clients: map[chan string]struct{}{}}
}

// Start opens a loopback listener on a random free port (idempotent) and returns the port.
func (h *Hub) Start() (int, error) {
	h.mu.Lock()
	defer h.mu.Unlock()
	if h.srv != nil {
		return h.port, nil
	}
	ln, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		return 0, err
	}
	h.port = ln.Addr().(*net.TCPAddr).Port
	mux := http.NewServeMux()
	mux.HandleFunc("/events", h.handleEvents)
	h.srv = &http.Server{Handler: mux}
	srv := h.srv
	go func() { _ = srv.Serve(ln) }()
	return h.port, nil
}

func frame(kind, payload string) string {
	payload = strings.ReplaceAll(payload, "\r", "")
	payload = strings.ReplaceAll(payload, "\n", "\\n")
	return "event: " + kind + "\ndata: " + payload + "\n\n"
}

// Publish broadcasts an event to every connected projector window.
func (h *Hub) Publish(kind, payload string) {
	f := frame(kind, payload)
	h.mu.Lock()
	switch kind {
	case "scene":
		h.lastScene = f
		h.lastPlay = ""
		h.lastOverlay = ""
	case "play":
		h.lastPlay = f
		h.lastPlayAt = time.Now()
		h.lastOverlay = ""
	case "multi", "groups":
		h.lastOverlay = f
		h.lastPlay = ""
	case "hide":
		h.lastPlay = ""
		h.lastOverlay = ""
	case "timer":
		h.lastTimer = f
	case "blackout":
		h.lastBlackout = !h.lastBlackout
	}
	for ch := range h.clients {
		select {
		case ch <- f:
		default:
		}
	}
	h.mu.Unlock()
}

// ClientCount returns how many projector windows are currently connected.
func (h *Hub) ClientCount() int {
	h.mu.Lock()
	defer h.mu.Unlock()
	return len(h.clients)
}

// WaitForClient blocks until a projector connects or the timeout expires.
func (h *Hub) WaitForClient(timeout time.Duration) bool {
	deadline := time.Now().Add(timeout)
	for time.Now().Before(deadline) {
		if h.ClientCount() > 0 {
			return true
		}
		time.Sleep(50 * time.Millisecond)
	}
	return h.ClientCount() > 0
}

// Close tells projectors to quit and stops the listener.
func (h *Hub) Close() {
	h.Publish("quit", "{}")
	time.Sleep(80 * time.Millisecond)
	h.mu.Lock()
	srv := h.srv
	h.srv = nil
	h.mu.Unlock()
	if srv != nil {
		_ = srv.Close()
	}
}

func (h *Hub) handleEvents(w http.ResponseWriter, r *http.Request) {
	fl, ok := w.(http.Flusher)
	if !ok {
		http.Error(w, "streaming unsupported", http.StatusInternalServerError)
		return
	}
	w.Header().Set("Content-Type", "text/event-stream")
	w.Header().Set("Cache-Control", "no-cache")
	w.Header().Set("Connection", "keep-alive")
	w.Header().Set("Access-Control-Allow-Origin", "*")

	ch := make(chan string, 64)
	h.mu.Lock()
	h.clients[ch] = struct{}{}
	var replay []string
	if h.lastScene != "" {
		replay = append(replay, h.lastScene)
	}
	if h.lastOverlay != "" {
		replay = append(replay, h.lastOverlay)
	} else if h.lastPlay != "" && time.Since(h.lastPlayAt) < 12*time.Second {
		replay = append(replay, h.lastPlay)
	}
	if h.lastTimer != "" {
		replay = append(replay, h.lastTimer)
	}
	if h.lastBlackout {
		replay = append(replay, frame("blackout", `{"force":true}`))
	}
	h.mu.Unlock()
	defer func() {
		h.mu.Lock()
		delete(h.clients, ch)
		h.mu.Unlock()
	}()

	fmt.Fprint(w, "retry: 800\n\n")
	for _, f := range replay {
		fmt.Fprint(w, f)
	}
	fl.Flush()

	tick := time.NewTicker(3 * time.Second)
	defer tick.Stop()
	for {
		select {
		case <-r.Context().Done():
			return
		case f := <-ch:
			fmt.Fprint(w, f)
			fl.Flush()
		case <-tick.C:
			fmt.Fprint(w, "event: ping\ndata: 1\n\n")
			fl.Flush()
		}
	}
}
