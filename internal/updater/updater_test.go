package updater

import (
	"os"
	"path/filepath"
	"testing"
)

func TestCompareSemver(t *testing.T) {
	if CompareSemver("1.2.0", "1.1.0") <= 0 {
		t.Fatal("expected 1.2.0 > 1.1.0")
	}
	if CompareSemver("v1.1.0", "1.1.0") != 0 {
		t.Fatal("expected v1.1.0 == 1.1.0")
	}
	if CompareSemver("1.0.9", "1.1.0") >= 0 {
		t.Fatal("expected 1.0.9 < 1.1.0")
	}
}

func TestLocalManifestCheckAndSkip(t *testing.T) {
	tmp := t.TempDir()
	manifest := filepath.Join(tmp, "version.json")
	raw := `{"version":"2.0.0","notes":"Ban cap nhat lon","downloadUrl":"https://example.com/GoiHocSinh-Setup.exe"}`
	if err := os.WriteFile(manifest, []byte(raw), 0o644); err != nil {
		t.Fatal(err)
	}

	info, err := Check(manifest, "", false)
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if !info.HasUpdate || info.LatestVersion != "2.0.0" {
		t.Fatalf("expected HasUpdate=true for 2.0.0, got %+v", info)
	}

	// Verify skipped version suppresses automatic banner
	infoSkipped, err := Check(manifest, "2.0.0", false)
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if infoSkipped.HasUpdate || !infoSkipped.Skipped {
		t.Fatalf("expected skipped update to have HasUpdate=false, got %+v", infoSkipped)
	}

	// Verify manual check overrides skipped version
	infoManual, err := Check(manifest, "2.0.0", true)
	if err != nil || !infoManual.HasUpdate {
		t.Fatalf("expected manual check to show update even if skipped, got %+v err=%v", infoManual, err)
	}
}
