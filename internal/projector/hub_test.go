package projector

import (
	"bufio"
	"fmt"
	"net/http"
	"strings"
	"testing"
	"time"
)

func TestHubReplaysSceneToLateClient(t *testing.T) {
	h := New()
	port, err := h.Start()
	if err != nil {
		t.Fatal(err)
	}
	defer h.Close()

	h.Publish("scene", `{"gameId":"ufo"}`)

	client := &http.Client{Timeout: 4 * time.Second}
	resp, err := client.Get(fmt.Sprintf("http://127.0.0.1:%d/events", port))
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = resp.Body.Close() }()

	sc := bufio.NewScanner(resp.Body)
	got := false
	for sc.Scan() {
		if strings.HasPrefix(sc.Text(), "event: scene") {
			got = true
			break
		}
	}
	if !got {
		t.Fatal("late projector client did not receive the replayed scene event")
	}
	if !h.WaitForClient(time.Second) {
		t.Fatal("expected a connected client")
	}
}

func TestHubReplaysMultiAndGroupsOverlay(t *testing.T) {
	h := New()
	port, err := h.Start()
	if err != nil {
		t.Fatal(err)
	}
	defer h.Close()

	h.Publish("scene", `{"gameId":"ufo"}`)
	h.Publish("multi", `{"res":{"winners":[{"id":"1","label":"An"}]}}`)

	client := &http.Client{Timeout: 4 * time.Second}
	resp, err := client.Get(fmt.Sprintf("http://127.0.0.1:%d/events", port))
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = resp.Body.Close() }()

	sc := bufio.NewScanner(resp.Body)
	gotMulti := false
	for sc.Scan() {
		if strings.HasPrefix(sc.Text(), "event: multi") {
			gotMulti = true
			break
		}
	}
	if !gotMulti {
		t.Fatal("late projector client did not receive replayed multi overlay event")
	}
}
