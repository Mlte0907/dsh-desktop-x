window.__ModuleLoader__.load({
  id: 'dsh-desktop-x-update',
  factory(require) {
    const React = require('react');
    const h = React.createElement;
    const NS = 'dsh-desktop-x-update';
    const STATUS_URL = '/api/dsh-desktop-x-update/status';
    const CHECK_URL = '/api/dsh-desktop-x-update/check';
    const INSTALL_URL = '/api/dsh-desktop-x-update/install';
    const DISMISS_KEY = 'dsh-desktop-x-update.dismissed';
    const FAILURE_DISMISS_KEY = 'dsh-desktop-x-update.dismissed-failure';
    const POLL_MS = 30 * 60 * 1000;
    const CLIENT_REQUEST_TIMEOUT_MS = 50 * 1000;
    const CLIENT_INSTALL_REQUEST_TIMEOUT_MS = 20 * 1000;
    const INSTALL_POLL_MS = 800;
    const CLIENT_INSTALL_ACTIVE = new Set([
      'starting',
      'downloading',
      'verifying',
      'preparing',
      'quitting',
      'installing',
    ]);
    const HOST_INSTALL_ACTIVE = new Set([
      'downloading',
      'verifying',
      'preparing',
      'quitting',
      'installing',
    ]);

    const TEXTS = {
      nav: ['桌面更新', 'Desktop update'],
      title: ['桌面更新', 'Desktop update'],
      intro: [
        '检查 dsh-desktop-x 的 GitHub Releases 是否有适用于 macOS Intel (x64) 的新版本，并在可用时一键升级。',
        'Checks dsh-desktop-x GitHub Releases for a newer build for macOS Intel (x64) and can update in one click when one is available.',
      ],
      current: ['当前版本', 'Current version'],
      latest: ['最新版本', 'Latest version'],
      check: ['检查更新', 'Check for updates'],
      checking: ['检查中…', 'Checking…'],
      retry: ['重试', 'Retry'],
      loading: ['正在检查更新…', 'Checking for updates…'],
      install: ['一键升级', 'Update now'],
      retryInstall: ['重试安装', 'Retry install'],
      manualDownload: ['手动下载 DMG', 'Download DMG manually'],
      installPreparing: ['正在准备更新…', 'Preparing update…'],
      installDownloading: ['正在下载更新…', 'Downloading update…'],
      installVerifying: ['正在校验 SHA-256…', 'Verifying SHA-256…'],
      installQuitting: ['正在等待 DSH 退出并安装…', 'Waiting for DSH to quit and install…'],
      installInstalling: ['正在安装并重启…', 'Installing and restarting…'],
      installDone: ['更新完成，正在重启 DSH…', 'Update installed; restarting DSH…'],
      installRestartHint: [
        '下载并校验完成后会自动退出 DSH、替换应用并重启。若 DSH 提示有运行中任务或定时提醒，请选择“退出”继续。',
        'Once downloaded and verified, DSH will quit, replace the app and restart itself. If DSH warns about running tasks or scheduled reminders, choose Quit to continue.',
      ],
      installQuitHint: [
        '如出现退出确认框，请选择“退出”继续安装。',
        'If a quit confirmation appears, choose Quit to continue the install.',
      ],
      lastChecked: ['上次检查', 'Last checked'],
      lastSuccess: ['上次成功检查', 'Last successful check'],
      neverChecked: ['尚未检查', 'Not checked yet'],
      upToDate: ['当前已是最新版本。', 'You are up to date.'],
      updateFound: ['发现新版本', 'Update available'],
      releasePage: ['发布页面', 'Release page'],
      releaseNotes: ['发布说明', 'Release notes'],
      notesTruncated: [
        '发布说明已在插件中截断，完整内容见发布页面。',
        'Release notes are truncated here; see the release page for the full text.',
      ],
      updated: ['更新时间', 'Updated'],
      asset: ['安装包', 'Installer'],
      size: ['大小', 'Size'],
      sha256: ['SHA-256', 'SHA-256'],
      checksumFile: ['SHA-256 文件', 'SHA-256 file'],
      noChecksum: ['发布未提供 SHA-256 值', 'No SHA-256 value was provided by the release'],
      unknown: ['未知', 'Unknown'],
      hostError: ['无法连接本机更新服务：', 'Could not reach the local update service:'],
      checkFailed: ['检查失败：', 'Check failed:'],
      errorNetwork: [
        '网络请求失败，请检查网络后重试。',
        'Network request failed. Check your connection and try again.',
      ],
      errorTimeout: ['GitHub 请求超时，请稍后重试。', 'The GitHub request timed out. Try again later.'],
      errorHttp: [
        'GitHub 请求暂时不可用（可能是匿名请求限流），请稍后重试。',
        'GitHub is temporarily unavailable (possibly anonymous rate limiting). Try again later.',
      ],
      errorResponse: [
        'GitHub API 返回了无法解析的内容。',
        'GitHub API returned an unexpected response.',
      ],
      errorCurrentVersion: [
        '无法读取当前 DSH 版本，因此不能判断是否有更新。',
        'Could not determine the current DSH version, so an update cannot be compared.',
      ],
      errorGeneric: ['更新检查失败。', 'The update check failed.'],
      noRelease: [
        'GitHub 上还没有找到适用于 macOS Intel 的发布包。',
        'No release with a macOS Intel package was found on GitHub.',
      ],
      limitation: [
        '一键升级会下载并校验 DMG，然后正常退出 DSH、替换应用并重启。也可以手动下载 DMG，但那条路径仍需要自己安装。',
        'Update now downloads and verifies the DMG, then quits DSH normally, replaces the app and restarts it. You can still download the DMG manually; that path still requires installing it yourself.',
      ],
      installErrorTitle: ['升级失败', 'Update failed'],
      installErrorUnsupported: ['当前环境不支持一键升级。', 'One-click update is not supported in this environment.'],
      installErrorNoChecksum: [
        '发布缺少 SHA-256，无法校验更新包完整性，不能自动安装。请手动下载。',
        'The release has no SHA-256, so package integrity cannot be checked and automatic install is unavailable. Download it manually.',
      ],
      installErrorPermission: [
        '没有写入应用目录或更新缓存目录的权限，无法自动安装。',
        'The app or update cache directory is not writable, so automatic install cannot proceed.',
      ],
      installErrorDownload: [
        '下载或校验更新失败，安装已取消。请重试。',
        'The update download or verification failed, so install was cancelled. Try again.',
      ],
      installErrorQuit: [
        'DSH 未在等待时间内退出，本次没有安装。请重新点击一键升级，并在退出确认框中选择“退出”。',
        'DSH did not exit within the wait time, so nothing was installed. Click Update now again and choose Quit in the confirmation.',
      ],
      installErrorInstall: [
        '安装失败，已尝试恢复原版本。请重试或手动下载。',
        'The install failed and the previous app was restored. Try again or download manually.',
      ],
      installErrorRollback: [
        '安装失败，且恢复原版本也失败。请查看日志并手动重装。',
        'The install failed and restoring the previous app also failed. Check the log and reinstall manually.',
      ],
      installErrorHost: [
        '无法连接本机更新服务，无法继续升级。',
        'Could not reach the local update service, so the update cannot continue.',
      ],
      installErrorNoUpdate: [
        '当前没有可安装的新版本。',
        'There is no newer version to install.',
      ],
      installErrorGeneric: [
        '升级失败，请重试或手动下载。',
        'The update failed. Try again or download manually.',
      ],
      installLogHint: [
        '详细日志：~/Library/Logs/dsh-desktop-x-update/install.log',
        'Details: ~/Library/Logs/dsh-desktop-x-update/install.log',
      ],
      privacyNote: [
        '检查时只向 GitHub 请求公开的 Releases 和更新包信息，不会发送本机数据。',
        'Checks only request public release and package information from GitHub; no local data is sent.',
      ],
      bannerTitle: ['发现桌面新版本', 'Desktop update available'],
      bannerCurrent: ['当前版本', 'Installed'],
      bannerHint: [
        '一键升级会自动下载、校验并重启 DSH；若有运行中任务或定时提醒，DSH 会先要求选择“退出”确认。',
        'Update now downloads, verifies and restarts DSH automatically; DSH asks you to choose Quit if running tasks or scheduled reminders exist.',
      ],
      later: ['稍后', 'Later'],
      platformUnsupportedTitle: ['当前平台不受支持', 'This platform is not supported'],
      platformUnsupportedBody: [
        '这个更新插件只适用于 macOS Intel (x64) 的 dsh-desktop-x 社区构建。',
        'This update plugin only applies to the dsh-desktop-x community build for macOS Intel (x64).',
      ],
      platformCurrent: ['当前平台', 'Current platform'],
    };

    const zh = {};
    const en = {};
    for (const [key, values] of Object.entries(TEXTS)) {
      zh[key] = values[0];
      en[key] = values[1];
    }

    const CSS = [
      '.dshux-settings{display:flex;flex-direction:column;gap:14px;max-width:640px;color:var(--dsw-alias-label-primary);font-size:13px;line-height:1.5}',
      '.dshux-head{display:flex;flex-direction:column;gap:4px}',
      '.dshux-title{margin:0;font-size:18px;font-weight:600;line-height:1.35}',
      '.dshux-desc{margin:0;color:var(--dsw-alias-label-secondary);font-size:13px;line-height:1.6}',
      '.dshux-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}',
      '.dshux-card{border:1px solid var(--dsw-alias-border-l1);border-radius:10px;padding:12px 14px;background:var(--dsw-alias-bg-layer-1);display:flex;flex-direction:column;gap:8px}',
      '.dshux-card-update{border-color:var(--dsw-alias-brand-primary)}',
      '.dshux-card-error{border-color:var(--dsw-alias-state-error-primary)}',
      '.dshux-ok strong{color:var(--dsw-alias-state-success-primary)}',
      '.dshux-label{font-size:12px;color:var(--dsw-alias-label-secondary)}',
      '.dshux-value{font-size:18px;font-weight:600;font-variant-numeric:tabular-nums;line-height:1.3;overflow-wrap:anywhere}',
      '.dshux-small{font-size:12px;color:var(--dsw-alias-label-secondary);line-height:1.55;overflow-wrap:anywhere}',
      '.dshux-actions{display:flex;flex-wrap:wrap;align-items:center;gap:8px}',
      '.dshux-progress{height:6px;border-radius:999px;background:var(--dsw-alias-bg-layer-2);overflow:hidden}',
      '.dshux-progress-fill{height:100%;background:var(--dsw-alias-brand-primary);transition:width .2s ease}',
      '.dshux-progress-row{display:flex;justify-content:space-between;align-items:center;gap:10px;font-size:12px;color:var(--dsw-alias-label-secondary);font-variant-numeric:tabular-nums}',
      '.dshux-btn{box-sizing:border-box;display:inline-flex;align-items:center;justify-content:center;gap:6px;border:1px solid var(--dsw-alias-border-l2);border-radius:8px;padding:6px 11px;background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);font:inherit;font-size:12.5px;font-weight:500;line-height:1.25;text-decoration:none;cursor:pointer}',
      '.dshux-btn:hover{border-color:var(--dsw-alias-brand-primary)}',
      '.dshux-btn:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:2px}',
      '.dshux-btn-primary{border-color:var(--dsw-alias-brand-primary);color:var(--dsw-alias-brand-primary);font-weight:600}',
      '.dshux-btn:disabled{opacity:.55;cursor:default}',
      '.dshux-row{display:flex;align-items:center;justify-content:space-between;gap:10px}',
      '.dshux-pill{display:inline-flex;align-items:center;border:1px solid var(--dsw-alias-border-l2);border-radius:999px;padding:2px 8px;font-size:11px;line-height:1.5;color:var(--dsw-alias-label-secondary);background:var(--dsw-alias-bg-layer-2);white-space:nowrap}',
      '.dshux-update-title{color:var(--dsw-alias-brand-primary)}',
      '.dshux-kv{display:grid;grid-template-columns:86px minmax(0,1fr);gap:4px 12px;font-size:12px;line-height:1.5}',
      '.dshux-key{color:var(--dsw-alias-label-secondary)}',
      '.dshux-mono{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:11px;line-height:1.5;color:var(--dsw-alias-label-secondary);overflow-wrap:anywhere;white-space:pre-wrap}',
      '.dshux-details summary{cursor:pointer;color:var(--dsw-alias-label-secondary);font-size:12px;line-height:1.5}',
      '.dshux-pre{margin:6px 0 0;padding:10px 12px;border:1px solid var(--dsw-alias-border-l1);border-radius:8px;background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-secondary);font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:12px;line-height:1.55;white-space:pre-wrap;overflow-wrap:anywhere;max-height:240px;overflow:auto}',
      '.dshux-banner{position:fixed;top:12px;left:50%;transform:translateX(-50%);z-index:60;box-sizing:border-box;width:min(400px,calc(100vw - 32px));display:flex;align-items:flex-start;gap:10px;padding:14px;border:1px solid var(--dsw-alias-border-l2);border-radius:12px;background:var(--dsw-alias-bg-overlay);color:var(--dsw-alias-label-primary);font-size:13px;line-height:1.5;pointer-events:auto}',
      '.dshux-banner-icon{flex:none;margin-top:1px;color:var(--dsw-alias-brand-primary)}',
      '.dshux-banner-body{display:flex;flex-direction:column;gap:2px;flex:1;min-width:0}',
      '.dshux-banner-title{font-weight:600;font-size:13px;line-height:1.45}',
      '.dshux-banner-sub{color:var(--dsw-alias-label-secondary);font-size:12px;line-height:1.5;overflow-wrap:anywhere}',
      '.dshux-error-text{color:var(--dsw-alias-state-error-primary)}',
      '.dshux-banner-actions{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px}',
      '@media (max-width:600px){.dshux-banner{top:12px;left:12px;right:12px;transform:none;width:auto}}',
      '@media (max-width:520px){.dshux-grid{grid-template-columns:1fr}.dshux-kv{grid-template-columns:1fr}.dshux-kv .dshux-key{padding-top:4px}}',
    ].join('\n');

    function createStore() {
      let snapshot = {
        data: null,
        loading: true,
        error: null,
        install: null,
        installTransportError: null,
      };
      const listeners = new Set();
      let pending = null;
      let timer = null;
      let disposed = false;
      const activeControllers = new Set();
      let installPollTimer = null;
      let installPollFailures = 0;

      function emit() {
        for (const listener of listeners) {
          try {
            listener();
          } catch {
            // One subscriber must not prevent the other components from updating.
          }
        }
      }

      function set(next) {
        snapshot = { ...snapshot, ...next };
        emit();
      }

      function clearInstallPoll() {
        if (installPollTimer !== null) {
          clearTimeout(installPollTimer);
          installPollTimer = null;
        }
      }

      function scheduleInstallPoll(delay = INSTALL_POLL_MS) {
        if (disposed) return;
        clearInstallPoll();
        installPollTimer = setTimeout(() => {
          installPollTimer = null;
          void pollInstall();
        }, delay);
      }

      async function refresh(force) {
        if (disposed) return null;
        if (pending) return pending;
        const url = force === true ? CHECK_URL : STATUS_URL;
        const method = force === true ? 'POST' : 'GET';
        const controller = new AbortController();
        const requestTimeout = setTimeout(
          () => controller.abort(),
          CLIENT_REQUEST_TIMEOUT_MS,
        );
        activeControllers.add(controller);
        set({ ...snapshot, loading: true, error: null });
        pending = (async () => {
          try {
            const response = await fetch(url, {
              method,
              headers: { Accept: 'application/json' },
              cache: 'no-store',
              signal: controller.signal,
            });
            let body = null;
            try {
              body = await response.json();
            } catch {
              body = null;
            }
            if (!response.ok || !body || body.ok !== true) {
              const detail =
                body && body.error
                  ? typeof body.error === 'string'
                    ? body.error
                    : body.error.message
                  : `HTTP ${response.status}`;
              throw new Error(detail || `HTTP ${response.status}`);
            }
            if (!disposed) set({ data: body, loading: false, error: null });
            return body;
          } catch (error) {
            if (!disposed) {
              set({
                ...snapshot,
                loading: false,
                error: controller.signal.aborted
                  ? 'The update request timed out.'
                  : error && error.message
                    ? error.message
                    : String(error),
              });
            }
            return null;
          } finally {
            clearTimeout(requestTimeout);
            activeControllers.delete(controller);
            pending = null;
          }
        })();
        return pending;
      }

      async function requestInstall(method) {
        const controller = new AbortController();
        const requestTimeout = setTimeout(
          () => controller.abort(),
          CLIENT_INSTALL_REQUEST_TIMEOUT_MS,
        );
        activeControllers.add(controller);
        try {
          const response = await fetch(INSTALL_URL, {
            method,
            headers:
              method === 'POST'
                ? { Accept: 'application/json', 'X-DSH-Update-Intent': '1' }
                : { Accept: 'application/json' },
            cache: 'no-store',
            signal: controller.signal,
          });
          let body = null;
          try {
            body = await response.json();
          } catch {
            body = null;
          }
          if (!response.ok || !body || body.ok !== true) {
            const detail =
              body && body.error
                ? typeof body.error === 'string'
                  ? body.error
                  : body.error.message
                : `HTTP ${response.status}`;
            throw new Error(detail || `HTTP ${response.status}`);
          }
          return body.install || null;
        } catch (error) {
          if (controller.signal.aborted) {
            throw new Error('The local update service did not respond in time.');
          }
          throw error;
        } finally {
          clearTimeout(requestTimeout);
          activeControllers.delete(controller);
        }
      }

      async function pollInstall() {
        if (disposed) return;
        try {
          const install = await requestInstall('GET');
          if (disposed) return;
          installPollFailures = 0;
          if (install && install.phase !== 'idle') {
            set({ install, installTransportError: null });
            if (HOST_INSTALL_ACTIVE.has(install.phase)) scheduleInstallPoll();
            else clearInstallPoll();
          } else if (snapshot.install && CLIENT_INSTALL_ACTIVE.has(snapshot.install.phase)) {
            set({ install: null, installTransportError: null });
            clearInstallPoll();
          }
        } catch (error) {
          if (disposed) return;
          installPollFailures += 1;
          // Transport failures are not terminal install results. Keep the
          // Host-produced phase and keep reconciling; the app may be quitting
          // while this old page is still alive.
          set({
            installTransportError:
              error && error.message ? error.message : String(error),
          });
          if (snapshot.install && CLIENT_INSTALL_ACTIVE.has(snapshot.install.phase)) {
            scheduleInstallPoll(Math.min(5000, 1000 + installPollFailures * 500));
          } else {
            clearInstallPoll();
          }
        }
      }

      async function loadInstallState() {
        try {
          const install = await requestInstall('GET');
          if (disposed) return;
          if (install && install.phase !== 'idle') {
            set({ install, installTransportError: null });
            if (HOST_INSTALL_ACTIVE.has(install.phase)) scheduleInstallPoll();
          }
        } catch {
          // Initial status is best-effort; failures should not cover the page.
        }
      }

      async function startInstall() {
        if (disposed) return null;
        const current = snapshot.install;
        if (current && CLIENT_INSTALL_ACTIVE.has(current.phase)) return current;
        installPollFailures = 0;
        clearInstallPoll();
        set({
          install: {
            phase: 'starting',
            version: snapshot.data && snapshot.data.latest ? snapshot.data.latest.version : null,
            downloadedBytes: 0,
            totalBytes:
              snapshot.data && snapshot.data.latest && snapshot.data.latest.asset
                ? snapshot.data.latest.asset.size
                : 0,
            error: null,
          },
          installTransportError: null,
        });
        try {
          const install = await requestInstall('POST');
          if (disposed) return null;
          set({ install, installTransportError: null });
          if (install && HOST_INSTALL_ACTIVE.has(install.phase)) scheduleInstallPoll();
          else clearInstallPoll();
          return install;
        } catch (error) {
          if (disposed) return null;
          installPollFailures += 1;
          set({
            installTransportError:
              error && error.message ? error.message : String(error),
          });
          scheduleInstallPoll(1000);
          return snapshot.install;
        }
      }

      function subscribe(listener) {
        listeners.add(listener);
        return () => {
          listeners.delete(listener);
        };
      }

      function start() {
        void refresh(false);
        void loadInstallState();
        timer = setInterval(() => {
          void refresh(false);
        }, POLL_MS);
        return () => {
          disposed = true;
          if (timer !== null) clearInterval(timer);
          timer = null;
          clearInstallPoll();
          for (const controller of activeControllers) {
            try {
              controller.abort();
            } catch {
              // Ignore an already-aborted request during teardown.
            }
          }
          activeControllers.clear();
        };
      }

      return {
        subscribe,
        getSnapshot: () => snapshot,
        refresh,
        start,
        startInstall,
      };
    }

    function readDismissed(storageKey = DISMISS_KEY) {
      try {
        return window.localStorage.getItem(storageKey) || '';
      } catch {
        return '';
      }
    }

    function writeDismissed(tag, storageKey = DISMISS_KEY) {
      try {
        window.localStorage.setItem(storageKey, tag);
      } catch {
        // Private browsing or a disabled storage implementation only affects
        // whether the dismissal survives a reload; the prompt still closes.
      }
    }

    function errorTitle(code, t) {
      switch (code) {
        case 'network':
          return t('errorNetwork');
        case 'timeout':
          return t('errorTimeout');
        case 'http':
          return t('errorHttp');
        case 'response':
          return t('errorResponse');
        case 'current-version':
          return t('errorCurrentVersion');
        default:
          return t('errorGeneric');
      }
    }

    function formatDate(value, localeId) {
      if (typeof value !== 'string' || value.length === 0) return '—';
      const date = new Date(value);
      if (Number.isNaN(date.getTime())) return value;
      try {
        const localeTag =
          localeId === 'zh' ? 'zh-CN' : localeId === 'en' ? 'en-US' : undefined;
        return localeTag ? date.toLocaleString(localeTag) : date.toLocaleString();
      } catch {
        return value;
      }
    }

    function formatSize(bytes) {
      if (!Number.isFinite(bytes)) return '—';
      if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
      return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
    }

    function isClientInstallActive(install) {
      return Boolean(install && CLIENT_INSTALL_ACTIVE.has(install.phase));
    }

    function installPercent(install) {
      const total = Number(install && install.totalBytes);
      const downloaded = Number(install && install.downloadedBytes);
      if (!Number.isFinite(total) || total <= 0 || !Number.isFinite(downloaded)) {
        return null;
      }
      return Math.max(0, Math.min(100, Math.round((downloaded / total) * 100)));
    }

    function installPhaseText(install, t) {
      if (!install) return '';
      switch (install.phase) {
        case 'starting':
        case 'preparing':
          return t('installPreparing');
        case 'downloading':
          return t('installDownloading');
        case 'verifying':
          return t('installVerifying');
        case 'quitting':
          return t('installQuitting');
        case 'installing':
          return t('installInstalling');
        case 'done':
          return t('installDone');
        default:
          return '';
      }
    }

    function installErrorText(error, t) {
      const code = error && error.code;
      switch (code) {
        case 'unsupported-install':
          return t('installErrorUnsupported');
        case 'no-checksum':
          return t('installErrorNoChecksum');
        case 'permission-denied':
          return t('installErrorPermission');
        case 'download-failed':
        case 'hash-mismatch':
        case 'size-mismatch':
          return t('installErrorDownload');
        case 'quit-timeout':
        case 'quit-failed':
        case 'host-still-running':
          return t('installErrorQuit');
        case 'rollback-failed':
          return t('installErrorRollback');
        case 'mount-failed':
        case 'app-not-found':
        case 'version-mismatch':
        case 'identifier-mismatch':
        case 'architecture-mismatch':
        case 'copy-failed':
        case 'backup-failed':
        case 'install-failed':
        case 'launch-failed':
        case 'helper-failed':
        case 'helper-exited':
        case 'helper-missing':
        case 'config-error':
        case 'aborted':
          return t('installErrorInstall');
        case 'no-update':
          return t('installErrorNoUpdate');
        case 'host':
          return t('installErrorHost');
        default:
          return t('installErrorGeneric');
      }
    }

    function InstallProgressView({ install, t }) {
      const percent = installPercent(install);
      return h(
        'div',
        { className: 'dshux-progress-wrap' },
        h(
          'div',
          { className: 'dshux-progress-row' },
          h('span', null, installPhaseText(install, t)),
          percent !== null ? h('span', null, `${percent}%`) : null,
        ),
        percent !== null
          ? h(
              'div',
              {
                className: 'dshux-progress',
                role: 'progressbar',
                'aria-valuemin': 0,
                'aria-valuemax': 100,
                'aria-valuenow': percent,
                'aria-label': installPhaseText(install, t),
                'aria-valuetext': `${percent}%`,
              },
              h('div', {
                className: 'dshux-progress-fill',
                style: { width: `${percent}%` },
              }),
            )
          : null,
        percent !== null && install.totalBytes
          ? h(
              'div',
              { className: 'dshux-small' },
              `${formatSize(install.downloadedBytes)} / ${formatSize(install.totalBytes)}`,
            )
          : null,
      );
    }

    function UpdateGlyph({ size = 16 }) {
      return h(
        'svg',
        {
          width: size,
          height: size,
          viewBox: '0 0 24 24',
          fill: 'none',
          stroke: 'currentColor',
          strokeWidth: 1.8,
          strokeLinecap: 'round',
          strokeLinejoin: 'round',
          'aria-hidden': true,
          style: { display: 'block', flex: 'none' },
        },
        [
          h('path', { key: 'arc', d: 'M19 12a7 7 0 1 1-2.1-5' }),
          h('path', { key: 'head', d: 'M19 4.5v4.2h-4.2' }),
          h('path', { key: 'stem', d: 'M12 8.7v6' }),
          h('path', { key: 'arrow', d: 'M9.5 12.2 12 14.7l2.5-2.5' }),
          h('path', { key: 'tray', d: 'M8.5 17.2h7' }),
        ],
      );
    }

    return {
      inject: ['slots', 'locale'],
      apply(ctx) {
        ctx.effect(() => ctx.locale.register(NS, { zh, en }));
        const t = ctx.locale.bind(NS);
        const store = createStore();
        ctx.effect(() => store.start());

        const subscribeLocale = (listener) => ctx.locale.subscribe(listener);
        const getLocale = () => ctx.locale.getSnapshot().active;

        function useStore() {
          return React.useSyncExternalStore(
            store.subscribe,
            store.getSnapshot,
            store.getSnapshot,
          );
        }

        function useLocale() {
          return React.useSyncExternalStore(subscribeLocale, getLocale, getLocale);
        }

        function SettingsPanel() {
          const snap = useStore();
          const activeLocale = useLocale();
          const data = snap.data;

          const content = [
            h(
              'div',
              { key: 'head', className: 'dshux-head' },
              h('h2', { className: 'dshux-title' }, t('title')),
              h('p', { className: 'dshux-desc' }, t('intro')),
            ),
          ];

          if (!data && snap.loading) {
            content.push(
              h(
                'div',
                {
                  key: 'loading',
                  className: 'dshux-card',
                  role: 'status',
                  'aria-live': 'polite',
                },
                t('loading'),
              ),
            );
          }

          if (!data && snap.error) {
            content.push(
              h(
                'div',
                { key: 'host-error', className: 'dshux-card dshux-card-error' },
                h('strong', null, t('hostError')),
                h('div', { className: 'dshux-small' }, snap.error),
                h(
                  'div',
                  { className: 'dshux-actions' },
                  h(
                    'button',
                    {
                      type: 'button',
                      className: 'dshux-btn',
                      disabled: snap.loading,
                      onClick: () => {
                        void store.refresh(false);
                      },
                    },
                    snap.loading ? t('checking') : t('retry'),
                  ),
                ),
              ),
            );
          }

          if (data && data.supported === false) {
            content.push(
              h(
                'div',
                { key: 'unsupported', className: 'dshux-card' },
                h('strong', null, t('platformUnsupportedTitle')),
                h('div', { className: 'dshux-small' }, t('platformUnsupportedBody')),
                h(
                  'div',
                  { className: 'dshux-small' },
                  `${t('platformCurrent')}: ${data.platform || '—'} ${data.arch || '—'}`,
                ),
              ),
            );
          }

          if (data && data.supported !== false) {
            content.push(
              h(
                'div',
                { key: 'versions', className: 'dshux-grid' },
                h(
                  'div',
                  { className: 'dshux-card' },
                  h('div', { className: 'dshux-label' }, t('current')),
                  h(
                    'div',
                    { className: 'dshux-value' },
                    data.currentVersion || t('unknown'),
                  ),
                ),
                h(
                  'div',
                  { className: 'dshux-card' },
                  h('div', { className: 'dshux-label' }, t('latest')),
                  h(
                    'div',
                    { className: 'dshux-value' },
                    data.latest && data.latest.version ? data.latest.version : '—',
                  ),
                ),
              ),
            );

            content.push(
              h(
                'div',
                { key: 'actions', className: 'dshux-actions' },
                h(
                  'button',
                  {
                    type: 'button',
                    className: 'dshux-btn',
                    disabled: snap.loading,
                    onClick: () => {
                      void store.refresh(true);
                    },
                  },
                  snap.loading ? t('checking') : t('check'),
                ),
                h(
                  'span',
                  { className: 'dshux-small' },
                  `${t('lastChecked')}: ${data.checkedAt ? formatDate(data.checkedAt, activeLocale) : t('neverChecked')}`,
                ),
              ),
            );

            if (snap.install) {
              const install = snap.install;
              if (install.phase === 'error') {
                const canRetry = Boolean(
                  data.latest &&
                    data.updateAvailable === true &&
                    data.latest.asset &&
                    data.latest.asset.sha256,
                );
                content.push(
                  h(
                    'div',
                    {
                      key: 'install-error',
                      className: 'dshux-card dshux-card-error',
                      role: 'alert',
                    },
                    [
                      h('strong', { key: 'title' }, t('installErrorTitle')),
                      h(
                        'div',
                        { key: 'text', className: 'dshux-small' },
                        installErrorText(install.error, t),
                      ),
                      install.error && install.error.message
                        ? h(
                            'div',
                            { key: 'raw', className: 'dshux-mono' },
                            install.error.message,
                          )
                        : null,
                      h(
                        'div',
                        { key: 'log', className: 'dshux-small' },
                        t('installLogHint'),
                      ),
                      h(
                        'div',
                        { key: 'actions', className: 'dshux-actions' },
                        [
                          canRetry
                            ? h(
                                'button',
                                {
                                  key: 'retry',
                                  type: 'button',
                                  className: 'dshux-btn dshux-btn-primary',
                                  onClick: () => {
                                    void store.startInstall();
                                  },
                                },
                                t('retryInstall'),
                              )
                            : null,
                          data.latest &&
                          data.latest.asset &&
                          data.latest.asset.browserDownloadUrl
                            ? h(
                                'a',
                                {
                                  key: 'manual',
                                  className: 'dshux-btn',
                                  href: data.latest.asset.browserDownloadUrl,
                                  target: '_blank',
                                  rel: 'noreferrer noopener',
                                },
                                t('manualDownload'),
                              )
                            : null,
                        ],
                      ),
                    ],
                  ),
                );
              } else if (install.phase === 'done') {
                content.push(
                  h(
                    'div',
                    { key: 'install-done', className: 'dshux-card dshux-ok' },
                    h('strong', null, t('installDone')),
                  ),
                );
              } else if (isClientInstallActive(install)) {
                content.push(
                  h(
                    'div',
                    {
                      key: 'install-progress',
                      className: 'dshux-card',
                      role: 'status',
                    },
                    [
                      h(InstallProgressView, {
                        key: 'progress',
                        install,
                        t,
                      }),
                      h(
                        'div',
                        { key: 'hint', className: 'dshux-small' },
                        install.phase === 'quitting'
                          ? t('installQuitHint')
                          : t('installRestartHint'),
                      ),
                      snap.installTransportError
                        ? h(
                            'div',
                            {
                              key: 'transport',
                              className: 'dshux-small dshux-error-text',
                            },
                            `${t('hostError')} ${snap.installTransportError}`,
                          )
                        : null,
                    ],
                  ),
                );
              }
            }

            if (data.error) {
              content.push(
                h(
                  'div',
                  { key: 'check-error', className: 'dshux-card dshux-card-error' },
                  h(
                    'strong',
                    null,
                    `${t('checkFailed')} ${errorTitle(data.error.code, t)}`,
                  ),
                  data.error.message
                    ? h('div', { className: 'dshux-small' }, data.error.message)
                    : null,
                  data.successAt
                    ? h(
                        'div',
                        { className: 'dshux-small' },
                        `${t('lastSuccess')}: ${formatDate(data.successAt, activeLocale)}`,
                      )
                    : null,
                ),
              );
            }

            if (data.currentVersionError) {
              content.push(
                h(
                  'div',
                  { key: 'version-error', className: 'dshux-card dshux-card-error' },
                  h('div', null, t('errorCurrentVersion')),
                  data.currentVersionError
                    ? h('div', { className: 'dshux-small' }, data.currentVersionError)
                    : null,
                ),
              );
            }

            if (data.latest && data.updateAvailable === true) {
              const release = data.latest;
              const asset = release.asset;
              content.push(
                h(
                  'div',
                  { key: 'update', className: 'dshux-card dshux-card-update' },
                  h(
                    'div',
                    { className: 'dshux-row' },
                    h(
                      'strong',
                      { className: 'dshux-update-title' },
                      `${t('updateFound')} ${release.version}`,
                    ),
                    release.tag
                      ? h('span', { className: 'dshux-pill' }, release.tag)
                      : null,
                  ),
                  release.name
                    ? h('div', { className: 'dshux-small' }, release.name)
                    : null,
                  release.publishedAt
                    ? h(
                        'div',
                        { className: 'dshux-small' },
                        `${t('updated')}: ${formatDate(release.publishedAt, activeLocale)}`,
                      )
                    : null,
                  h(
                    'div',
                    { className: 'dshux-kv' },
                    h('span', { className: 'dshux-key' }, t('asset')),
                    h('span', { className: 'dshux-mono' }, asset.name),
                    h('span', { className: 'dshux-key' }, t('size')),
                    h('span', null, formatSize(asset.size)),
                    h('span', { className: 'dshux-key' }, t('sha256')),
                    h(
                      'span',
                      { className: 'dshux-mono' },
                      asset.sha256 || t('noChecksum'),
                    ),
                  ),
                  h(
                    'div',
                    { className: 'dshux-actions' },
                    h(
                      'button',
                      {
                        type: 'button',
                        className: 'dshux-btn dshux-btn-primary',
                        disabled:
                          !asset.sha256 || isClientInstallActive(snap.install),
                        onClick: () => {
                          void store.startInstall();
                        },
                      },
                      t('install'),
                    ),
                    h(
                      'a',
                      {
                        className: 'dshux-btn',
                        href: asset.browserDownloadUrl,
                        target: '_blank',
                        rel: 'noreferrer noopener',
                      },
                      t('manualDownload'),
                    ),
                    release.htmlUrl
                      ? h(
                          'a',
                          {
                            className: 'dshux-btn',
                            href: release.htmlUrl,
                            target: '_blank',
                            rel: 'noreferrer noopener',
                          },
                          t('releasePage'),
                        )
                      : null,
                    asset.checksumUrl
                      ? h(
                          'a',
                          {
                            className: 'dshux-btn',
                            href: asset.checksumUrl,
                            target: '_blank',
                            rel: 'noreferrer noopener',
                          },
                          t('checksumFile'),
                        )
                      : null,
                  ),
                  release.releaseNotes
                    ? h(
                        'details',
                        { className: 'dshux-details' },
                        h('summary', null, t('releaseNotes')),
                        h('pre', { className: 'dshux-pre' }, release.releaseNotes),
                        release.releaseNotesTruncated
                          ? h('div', { className: 'dshux-small' }, t('notesTruncated'))
                          : null,
                      )
                    : null,
                ),
              );
            }

            if (
              data.latest &&
              data.updateAvailable !== true &&
              !data.currentVersionError &&
              !data.error
            ) {
              content.push(
                h(
                  'div',
                  { key: 'up-to-date', className: 'dshux-card dshux-ok' },
                  h('strong', null, t('upToDate')),
                  data.latest.name
                    ? h('div', { className: 'dshux-small' }, data.latest.name)
                    : null,
                ),
              );
            }

            if (!data.latest && !data.error && data.checkedAt) {
              content.push(
                h('div', { key: 'no-release', className: 'dshux-card' }, t('noRelease')),
              );
            }

            if (snap.error) {
              content.push(
                h(
                  'div',
                  { key: 'client-error', className: 'dshux-card dshux-card-error' },
                  h('strong', null, t('hostError')),
                  h('div', { className: 'dshux-small' }, snap.error),
                ),
              );
            }
          }

          if (data && data.supported !== false) {
            content.push(
              h(
                'div',
                { key: 'notes', className: 'dshux-card' },
                h('div', { className: 'dshux-small' }, t('limitation')),
                h('div', { className: 'dshux-small' }, t('privacyNote')),
              ),
            );
          }

          return h(
            'section',
            { className: 'dshux-settings', 'aria-label': t('title') },
            h('style', null, CSS),
            content,
          );
        }

        function UpdateBanner() {
          const snap = useStore();
          useLocale();
          const [dismissed, setDismissed] = React.useState(() => readDismissed());
          const [failureDismissed, setFailureDismissed] = React.useState(() =>
            readDismissed(FAILURE_DISMISS_KEY),
          );
          const data = snap.data;
          if (!data || !data.latest || data.updateAvailable !== true) return null;

          const release = data.latest;
          const install = snap.install;
          const installing = isClientInstallActive(install);
          const failed = Boolean(install && install.phase === 'error');
          const dismissKey =
            release.tag ||
            release.version ||
            (release.asset && release.asset.name) ||
            'update';
          if (!installing) {
            if (failed && failureDismissed === dismissKey) return null;
            if (!failed && dismissed === dismissKey) return null;
          }
          const dismiss = () => {
            if (failed) {
              writeDismissed(dismissKey, FAILURE_DISMISS_KEY);
              setFailureDismissed(dismissKey);
            } else {
              writeDismissed(dismissKey);
              setDismissed(dismissKey);
            }
          };

          const bannerActions = [];
          if (!installing) {
            bannerActions.push(
              h(
                'button',
                {
                  key: 'install',
                  type: 'button',
                  className: 'dshux-btn dshux-btn-primary',
                  disabled: !release.asset.sha256,
                  onClick: () => {
                    void store.startInstall();
                  },
                },
                failed ? t('retryInstall') : t('install'),
              ),
            );
            if (release.htmlUrl) {
              bannerActions.push(
                h(
                  'a',
                  {
                    key: 'release',
                    className: 'dshux-btn',
                    href: release.htmlUrl,
                    target: '_blank',
                    rel: 'noreferrer noopener',
                  },
                  t('releasePage'),
                ),
              );
            }
            bannerActions.push(
              h(
                'button',
                {
                  key: 'later',
                  type: 'button',
                  className: 'dshux-btn',
                  onClick: dismiss,
                },
                t('later'),
              ),
            );
          }

          return h(
            'div',
            {
              className: 'dshux-banner',
              role: 'status',
              'aria-live': 'polite',
            },
            h('style', null, CSS),
            h(
              'div',
              { className: 'dshux-banner-icon' },
              h(UpdateGlyph, { size: 20 }),
            ),
            h(
              'div',
              { className: 'dshux-banner-body' },
              h(
                'div',
                { className: 'dshux-banner-title' },
                `${t('bannerTitle')} ${release.version}`,
              ),
              h(
                'div',
                { className: 'dshux-banner-sub' },
                `${t('bannerCurrent')}: ${data.currentVersion || t('unknown')}`,
              ),
              installing
                ? h(InstallProgressView, { install, t })
                : failed
                  ? h(
                      'div',
                      { className: 'dshux-banner-sub dshux-error-text' },
                      installErrorText(install.error, t),
                    )
                  : null,
              failed && install.error && install.error.message
                ? h('div', { className: 'dshux-banner-sub' }, install.error.message)
                : null,
              installing
                ? h(
                    'div',
                    { className: 'dshux-banner-sub' },
                    install.phase === 'quitting'
                      ? t('installQuitHint')
                      : t('installRestartHint'),
                  )
                : null,
              installing && snap.installTransportError
                ? h(
                    'div',
                    { className: 'dshux-banner-sub dshux-error-text' },
                    `${t('hostError')} ${snap.installTransportError}`,
                  )
                : null,
              !installing
                ? h('div', { className: 'dshux-banner-sub' }, t('bannerHint'))
                : null,
              bannerActions.length > 0
                ? h('div', { className: 'dshux-banner-actions' }, bannerActions)
                : null,
            ),
          );
        }

        ctx.slots.inject('settings.section', () =>
          ctx.slots.register(
            {
              name: 'settings.section',
              id: NS,
              order: 110,
              label: () => t('nav'),
            },
            SettingsPanel,
          ),
        );

        ctx.slots.inject('settings.section.icon', () =>
          ctx.slots.register(
            { name: 'settings.section.icon', id: NS },
            (owner = {}) => h(UpdateGlyph, { size: owner.size || 16 }),
          ),
        );

        ctx.slots.inject('shell.overlay', () =>
          ctx.slots.register(
            { name: 'shell.overlay', id: `${NS}.banner` },
            UpdateBanner,
          ),
        );
      },
    };
  },
});
