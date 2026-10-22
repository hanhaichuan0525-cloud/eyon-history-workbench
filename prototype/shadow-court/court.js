/* Independent UI prototype: no host, chat, generation, worldbook or MVU access. */
document.addEventListener('alpine:init', () => {
  Alpine.data('court', () => ({
    theme: 'night', proseFont: 'kai', proseSize: 14, inRuin: false, timeView: 'reality',
    ruinOpen: false, bubble: false, curtainsOpen: true,
    spaceTitle: '', spaceDescription: '', record: {}, archiveOperation: '', replayTimer: 0,
    overview: window.ShadowCourtOverview.project(window.ShadowCourtOverview.previewSnapshot),
    init() {
      let saved = {};
      try { saved = JSON.parse(localStorage.getItem('shadow-court-prototype-v1') || '{}'); } catch { /* Optional storage. */ }
      const params = new URLSearchParams(location.search);
      this.theme = ['night', 'day'].includes(params.get('theme')) ? params.get('theme') : saved.theme === 'day' ? 'day' : 'night';
      this.proseFont = saved.proseFont === 'system' ? 'system' : 'kai';
      this.proseSize = [14, 16, 18].includes(saved.proseSize) ? saved.proseSize : 14;
      this.setJourneyPreview(params.get('state') === 'active' ? 'active' : 'idle');
      document.documentElement.dataset.theme = this.theme;
      this.$watch('theme', value => { document.documentElement.dataset.theme = value; });
      let visited = true;
      try { visited = sessionStorage.getItem('shadow-court-seen') === '1'; sessionStorage.setItem('shadow-court-seen', '1'); } catch { /* Static UI remains usable. */ }
      if (!visited && !matchMedia('(prefers-reduced-motion: reduce)').matches) this.replayCurtain();
      this.$nextTick(() => {
        for (const dialog of document.querySelectorAll('dialog')) {
          dialog.addEventListener('click', event => { if (event.target === dialog) { const r = dialog.getBoundingClientRect(); if (event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom) dialog.close(); } });
        }
      });
    },
    saveSettings() {
      document.documentElement.dataset.theme = this.theme;
      try { localStorage.setItem('shadow-court-prototype-v1', JSON.stringify({ theme: this.theme, proseFont: this.proseFont, proseSize: this.proseSize })); } catch { /* No storage is required for functionality. */ }
    },
    toggleTheme() { this.theme = this.theme === 'night' ? 'day' : 'night'; this.saveSettings(); },
    setJourneyPreview(value) {
      this.inRuin = value === 'active';
      this.overview.runtime.flowState = this.inRuin ? 'exploring' : 'idle';
      this.overview.runtime.stateLabel = this.inRuin ? '墟境探索中' : '现实待命';
      this.overview.runtime.runId = this.inRuin ? '离线旅程' : '';
      this.timeView = this.inRuin ? 'ruin' : 'reality';
    },
    // Viewing a card is not entering or returning from history.
    toggleTimeView() {
      if (!this.inRuin) return;
      this.timeView = this.timeView === 'ruin' ? 'reality' : 'ruin';
    },
    destroy() { clearTimeout(this.replayTimer); },
    replayCurtain() {
      clearTimeout(this.replayTimer);
      if (matchMedia('(prefers-reduced-motion: reduce)').matches) { this.curtainsOpen = true; return; }
      this.curtainsOpen = false;
      this.replayTimer = setTimeout(() => { this.curtainsOpen = true; }, 120);
    },
    open(id) { const dialog = document.getElementById(id); if (!dialog.open) dialog.showModal(); },
    close(id) { document.getElementById(id).close(); },
    settings() { this.open('settings'); },
    space(title) {
      if (document.getElementById('navigation').open) this.close('navigation');
      this.spaceTitle = title;
      this.spaceDescription = {
        '宗族谱系': '在谱系厅查看家族的分支、血缘与承袭关系',
        '墟境生成': '下一处将是悬浮古匣与展开的史稿，你在这里选择地点、时期与叙事气质',
        '墟境任务': '旅程中的阶段目标将陈列在独立任务空间，与当前历史相接',
        '蝴蝶效应': '在回响厅调整历史波动，完成确认后从工作台遣返',
        '传记书库': '从书脊抽出一部传记，沿起源、历史经历与现世续章阅读'
      }[title] || '';
      this.open('space');
    },
    applySnapshot(snapshot, failedRunReasons = {}) {
      const previousRun = this.overview.runtime.runId;
      const wasInRuin = this.inRuin;
      this.overview = window.ShadowCourtOverview.project(snapshot, failedRunReasons);
      this.inRuin = this.overview.runtime.flowState !== 'idle';
      // Ordinary refresh keeps the reading side; a changed journey selects its current time.
      if (!this.inRuin || wasInRuin !== this.inRuin || previousRun !== this.overview.runtime.runId) {
        this.timeView = this.inRuin ? 'ruin' : 'reality';
      }
      if (this.record.key) {
        const selected = this.overview.archives.find(item => item.key === this.record.key);
        if (!selected) {
          this.close('archive-operation');
          this.close('reader');
        }
        this.record = selected || {};
      }
    },
    previewArchiveOperation(kind) {
      this.archiveOperation = kind === 'retry' ? 'retry' : 'delete';
      this.open('archive-operation');
    },
    read(key) {
      const record = this.overview.archives.find(item => item.key === key);
      if (!record) return;
      this.record = record;
      this.open('reader');
    }
  }));
});
