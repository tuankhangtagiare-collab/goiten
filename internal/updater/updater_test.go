package updater

import (
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"testing"
)

func TestCompareSemver(t *testing.T) {
	if CompareSemver("1.3.0", "1.2.0") <= 0 {
		t.Fatal("expected 1.3.0 > 1.2.0")
	}
	if CompareSemver("v1.2.0", "1.2.0") != 0 {
		t.Fatal("expected v1.2.0 == 1.2.0")
	}
	if CompareSemver("1.0.9", "1.1.0") >= 0 {
		t.Fatal("expected 1.0.9 < 1.1.0")
	}
}

func TestLocalManifestCheckSkipAnd404Guard(t *testing.T) {
	// Spin up local HTTP test server serving a valid 200 OK .exe and a 404 missing .exe
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/GoiHocSinh-Setup.exe" {
			w.WriteHeader(http.StatusOK)
			_, _ = w.Write([]byte("MZ-mock-pe"))
			return
		}
		http.NotFound(w, r)
	}))
	defer srv.Close()

	tmp := t.TempDir()
	manifest := filepath.Join(tmp, "version.json")
	raw := fmt.Sprintf(`{"version":"9.0.0","notes":"Ban cap nhat lon","downloadUrl":"%s/GoiHocSinh-Setup.exe"}`, srv.URL)
	if err := os.WriteFile(manifest, []byte(raw), 0o644); err != nil {
		t.Fatal(err)
	}

	info, err := Check(manifest, "", false)
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if !info.HasUpdate || info.LatestVersion != "9.0.0" {
		t.Fatalf("expected HasUpdate=true for 9.0.0, got %+v", info)
	}

	// Verify skipped version suppresses automatic banner
	infoSkipped, err := Check(manifest, "9.0.0", false)
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if infoSkipped.HasUpdate || !infoSkipped.Skipped {
		t.Fatalf("expected skipped update to have HasUpdate=false, got %+v", infoSkipped)
	}

	// Verify manual check overrides skipped version
	infoManual, err := Check(manifest, "9.0.0", true)
	if err != nil || !infoManual.HasUpdate {
		t.Fatalf("expected manual check to show update even if skipped, got %+v err=%v", infoManual, err)
	}
}
