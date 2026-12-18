window.__ModuleLoader__.load({
  id: 'dsh-desktop-x-update',
  factory(require) {
    const React = require('react');
    const h = React.createElement;
    const NS = 'dsh-desktop-x-update';
    const STATUS_URL = '/api/dsh-desktop-x-update/status';
    const CHECK_URL = '/api/dsh-desktop-x-update/check';
    const DISMISS_KEY = 'dsh-desktop-x-update.dismissed';
    const POLL_MS = 30 * 60 * 1000;
    const CLIENT_REQUEST_TIMEOUT_MS = 50 * 1000;

    const TEXTS = {
      nav: ['桌面更新', 'Desktop update'],
      title: ['桌面更新', 'Desktop update'],
      intro: [
        '检查 dsh-desktop-x 的 GitHub Releases 是否有适用于 macOS Intel (x64) 的新版本。',
        'Checks dsh-desktop-x GitHub Releases for a newer build for macOS Intel (x64).',
      ],
      current: ['当前版本', 'Current version'],
      latest: ['最新版本', 'Latest version'],
      check: ['检查更新', 'Check for updates'],
      checking: ['检查中…', 'Checking…'],
      retry: ['重试', 'Retry'],
      loading: ['正在检查更新…', 'Checking for updates…'],
      lastChecked: ['上次检查', 'Last checked'],
      lastSuccess: ['上次成功检查', 'Last successful check'],
      neverChecked: ['尚未检查', 'Not checked yet'],
      upToDate: ['当前已是最新版本。', 'You are up to date.'],
      updateFound: ['发现新版本', 'Update available'],
      download: ['下载 DMG', 'Download DMG'],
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
        '当前版本只负责检测更新、显示提示和打开发布/下载链接；它不会自动替换正在运行的应用。下载 DMG 后仍需手动安装。',
        'This version only detects updates, shows a notice, and links to the release/download. It does not replace the running app; after downloading the DMG, install it manually.',
      ],
      privacyNote: [
        '检查时只向 GitHub 请求公开的 Releases 和更新包信息，不会发送本机数据。',
        'Checks only request public release and package information from GitHub; no local data is sent.',
      ],
      bannerTitle: ['发现桌面新版本', 'Desktop update available'],
      bannerCurrent: ['当前版本', 'Installed'],
      bannerHint: ['下载后需手动安装，不会自动替换应用。', 'Downloading does not install automatically; install it manually.'],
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
      '.dshux-banner-actions{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px}',
      '@media (max-width:600px){.dshux-banner{top:12px;left:12px;right:12px;transform:none;width:auto}}',
      '@media (max-width:520px){.dshux-grid{grid-template-columns:1fr}.dshux-kv{grid-template-columns:1fr}.dshux-kv .dshux-key{padding-top:4px}}',
    ].join('\n');

    function createStore() {
      let snapshot = { data: null, loading: true, error: null };
      const listeners = new Set();
      let pending = null;
      let timer = null;
      let disposed = false;
      const activeControllers = new Set();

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
        snapshot = next;
        emit();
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

      function subscribe(listener) {
        listeners.add(listener);
        return () => {
          listeners.delete(listener);
        };
      }

      function start() {
        void refresh(false);
        timer = setInterval(() => {
          void refresh(false);
        }, POLL_MS);
        return () => {
          disposed = true;
          if (timer !== null) clearInterval(timer);
          timer = null;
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
      };
    }

    function readDismissed() {
      try {
        return window.localStorage.getItem(DISMISS_KEY) || '';
      } catch {
        return '';
      }
    }

    function writeDismissed(tag) {
      try {
        window.localStorage.setItem(DISMISS_KEY, tag);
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
                      'a',
                      {
                        className: 'dshux-btn dshux-btn-primary',
                        href: asset.browserDownloadUrl,
                        target: '_blank',
                        rel: 'noreferrer noopener',
                      },
                      t('download'),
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
          const data = snap.data;
          if (!data || !data.latest || data.updateAvailable !== true) return null;

          const release = data.latest;
          const dismissKey =
            release.tag ||
            release.version ||
            (release.asset && release.asset.name) ||
            'update';
          if (dismissed === dismissKey) return null;
          const dismiss = () => {
            writeDismissed(dismissKey);
            setDismissed(dismissKey);
          };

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
              h('div', { className: 'dshux-banner-sub' }, t('bannerHint')),
              h(
                'div',
                { className: 'dshux-banner-actions' },
                h(
                  'a',
                  {
                    className: 'dshux-btn dshux-btn-primary',
                    href: release.asset.browserDownloadUrl,
                    target: '_blank',
                    rel: 'noreferrer noopener',
                  },
                  t('download'),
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
                h(
                  'button',
                  {
                    type: 'button',
                    className: 'dshux-btn',
                    onClick: dismiss,
                  },
                  t('later'),
                ),
              ),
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
