// Clean bridge to Go backend methods exposed via Wails v2 bindings
window.API = (function () {
  function backend() {
    if (window.go && window.go.main && window.go.main.App) {
      return window.go.main.App;
    }
    throw new Error('Không tìm thấy kết nối Wails Backend (window.go.main.App).');
  }

  return {
    // Fast single-call startup bootstrap & onboarding
    getBootstrap: () => backend().GetBootstrap(),

    // TV / Projector window
    startProjector: () => backend().StartProjector(),
    stopProjector: () => backend().StopProjector(),
    isProjectorActive: () => backend().IsProjectorActive(),
    isProjectorBlackout: () => backend().IsProjectorBlackout(),
    toggleProjectorBlackout: () => backend().ToggleProjectorBlackout(),
    projectorPublish: (kind, obj) => backend().ProjectorPublish(kind, JSON.stringify(obj || {})),
    completeFirstRunSetup: (launchAtStartup, minimizeToTray, soundEnabled) =>
      backend().CompleteFirstRunSetup(Boolean(launchAtStartup), Boolean(minimizeToTray), Boolean(soundEnabled)),

    // Auto-Update & System Tray / Lifecycle
    checkForUpdate: (manual) => backend().CheckForUpdate(Boolean(manual)),
    skipUpdateVersion: (ver) => backend().SkipUpdateVersion(ver || ''),
    applyUpdate: (downloadUrl) => backend().ApplyUpdate(downloadUrl || ''),
    hideToTray: () => backend().HideToTray(),
    quitApp: () => backend().QuitApp(),

    // Full Database Backup & Restore
    exportFullBackup: () => backend().ExportFullBackup(),
    importFullBackup: () => backend().ImportFullBackup(),

    // Classes & Students
    listClasses: () => backend().ListClasses(),
    getClass: (id) => backend().GetClass(id),
    createClass: (name, names) => backend().CreateClass(name, names || []),
    renameClass: (id, newName) => backend().RenameClass(id, newName),
    deleteClass: (id) => backend().DeleteClass(id),
    duplicateClass: (id, newName) => backend().DuplicateClass(id, newName || ''),
    addStudents: (classId, names) => backend().AddStudents(classId, names),
    updateStudent: (classId, studentId, newName) => backend().UpdateStudent(classId, studentId, newName),
    deleteStudent: (classId, studentId) => backend().DeleteStudent(classId, studentId),
    sortStudents: (classId, order) => backend().SortStudents(classId, order),
    toggleStudentAbsent: (classId, studentId) => backend().ToggleStudentAbsent(classId, studentId),
    clearClassAbsences: (classId) => backend().ClearClassAbsences(classId),
    addStudentStars: (classId, studentId, delta) => backend().AddStudentStars(classId, studentId, delta),
    resetClassStars: (classId) => backend().ResetClassStars(classId),
    saveQuizQuestions: (questions) => backend().SaveQuizQuestions(questions || []),

    // Excel / CSV
    selectAndPreviewExcel: () => backend().SelectAndPreviewExcel(),
    confirmImportExcel: (filePath, className, columnIndex, skipHeader) =>
      backend().ConfirmImportExcel(filePath, className, columnIndex, skipHeader),
    exportClassExcel: (classId) => backend().ExportClassExcel(classId),
    exportSampleExcel: () => backend().ExportSampleExcel(),

    // Selection Engine
    pick: (req) => backend().Pick(req),
    skipLastPick: (sessionKey, targetId, historyId) => backend().SkipLastPick(sessionKey, targetId, historyId),
    getSessionStatus: (targetType, classId, rangeMin, rangeMax) =>
      backend().GetSessionStatus(targetType, classId || '', rangeMin || 1, rangeMax || 35),
    resetSession: (sessionKey) => backend().ResetSession(sessionKey || ''),
    resetAllSessions: () => backend().ResetAllSessions(),
    makeRandomGroups: (req, groupCount) => backend().MakeRandomGroups(req, groupCount || 4),
    pickMultiple: (req, count) => backend().PickMultiple(req, count || 2),

    // Teacher Projector / PowerPoint Overlay / Shortcuts
    listMonitors: () => backend().ListMonitors(),
    toggleProjectorScreen: () => backend().ToggleProjectorScreen(),
    setMiniOverlayMode: (enabled, preferProjector) =>
      backend().SetMiniOverlayMode(Boolean(enabled), Boolean(preferProjector)),
    setAlwaysOnTop: (enabled) => backend().SetAlwaysOnTop(Boolean(enabled)),
    createDesktopAndTaskbarShortcuts: () => backend().CreateDesktopAndTaskbarShortcuts(),

    // Games
    listGames: () => backend().ListGames(),

    // History
    listHistory: (classId) => backend().ListHistory(classId || ''),
    deleteHistoryEntry: (id) => backend().DeleteHistoryEntry(id),
    clearHistory: (classId) => backend().ClearHistory(classId || ''),
    getHistoryStats: (classId) => backend().GetHistoryStats(classId || ''),

    // Settings & Window
    getSettings: () => backend().GetSettings(),
    saveSettings: (s) => backend().SaveSettings(s),
    toggleFullscreen: () => backend().ToggleFullscreen(),
    isFullscreen: () => backend().IsFullscreen(),
    getDataInfo: () => backend().GetDataInfo(),
  };
})();
