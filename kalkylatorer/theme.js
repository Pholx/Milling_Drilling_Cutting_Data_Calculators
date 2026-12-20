/**
 * theme.js
 * Shared UI & PWA script for Cutting Data PRO. Handles:
 *  1. Theme (light/dark) - toggled on <html> to prevent FOUC.
 *  2. Shared Machine Max RPM persistence across all 8 calculators (default 12000).
 *  3. Tooltip positioning (--tt-x / --tt-y) via event delegation.
 *  4. Guide & Theory modal open/close, backdrop click, and Escape key accessibility.
 *  5. Service Worker registration (PWA) across root and calculator pages.
 *
 * Usage: <script src="theme.js"></script> or <script src="kalkylatorer/theme.js"></script>
 *        at the end of <body>.
 */
(function () {
    'use strict';

    // Keep APP_VERSION in sync with CACHE_NAME in service-worker.js
    const APP_VERSION = 'v1.51.1';
    // Capture currentScript.src synchronously before DOMContentLoaded clears it
    const SELF_SRC = (document.currentScript && document.currentScript.src) || '';
    const DEBUG = false;
    let hasUserInteracted = false;

    const log  = (...args) => { if (DEBUG) console.log('[App]', ...args); };
    const warn = (...args) => { if (DEBUG) console.warn('[App]', ...args); };

    // =============================================================
    // 1. THEME MANAGEMENT
    // =============================================================
    const STORAGE_KEY = 'theme';
    const DARK_CLASS = 'dark';

    function getPreferredTheme() {
        try {
            const saved = localStorage.getItem(STORAGE_KEY);
            if (saved === 'dark' || saved === 'light') return saved;
        } catch (e) { /* localStorage may be blocked */ }
        return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    }

    function applyTheme(theme) {
        document.documentElement.classList.toggle(DARK_CLASS, theme === 'dark');
    }

    function updateIcon() {
        const toggle = document.getElementById('themeToggle');
        if (!toggle) return;
        toggle.textContent = document.documentElement.classList.contains(DARK_CLASS) ? '☀️' : '🌙';
    }

    function toggleTheme() {
        const isDark = document.documentElement.classList.toggle(DARK_CLASS);
        try {
            localStorage.setItem(STORAGE_KEY, isDark ? 'dark' : 'light');
        } catch (e) { /* ignore */ }
        updateIcon();
    }

    function wireToggleButton() {
        const toggle = document.getElementById('themeToggle');
        if (!toggle || toggle.dataset.themeWired === 'true') return;
        toggle.dataset.themeWired = 'true';
        toggle.addEventListener('click', toggleTheme);
    }

    function initTheme() {
        applyTheme(getPreferredTheme());
        updateIcon();
        wireToggleButton();
    }

    // =============================================================
    // 2. SHARED MACHINE MAX RPM (Default: 12000 rpm)
    // =============================================================
    const MAX_RPM_KEY = 'maxRpm';
    const DEFAULT_MAX_RPM = '12000';

    function getMaxRpmInput() {
        return document.getElementById('maxRpm') || document.getElementById('n_max');
    }

    function getSavedMaxRpm() {
        try {
            const saved = localStorage.getItem(MAX_RPM_KEY);
            if (saved && parseFloat(saved.replace(',', '.')) > 0) {
                return saved;
            }
        } catch (e) { /* localStorage may be blocked */ }
        return DEFAULT_MAX_RPM;
    }

    function saveMaxRpm(rawValue) {
        const cleaned = String(rawValue || '').trim().replace(',', '.');
        const num = parseFloat(cleaned);
        if (!Number.isFinite(num) || num <= 0) return;
        try {
            localStorage.setItem(MAX_RPM_KEY, String(Math.round(num)));
        } catch (e) { /* ignore */ }
    }

    function syncMaxRpmToDom() {
        const input = getMaxRpmInput();
        if (!input) return;

        input.value = getSavedMaxRpm();

        if (input.dataset.maxRpmWired !== 'true') {
            input.dataset.maxRpmWired = 'true';
            input.addEventListener('input', () => saveMaxRpm(input.value));
            input.addEventListener('change', () => saveMaxRpm(input.value));
        }
    }

    // Apply synchronously right away so calculator DOMContentLoaded initial calculations
    // already read the persisted Max RPM (theme.js loads at the end of <body>).
    syncMaxRpmToDom();

    window.addEventListener('storage', (e) => {
        if (e.key === MAX_RPM_KEY && e.newValue) {
            const input = getMaxRpmInput();
            if (input && parseFloat(e.newValue) > 0) {
                input.value = e.newValue;
                input.dispatchEvent(new Event('input', { bubbles: true }));
            }
        }
    });

    // =============================================================
    // 3. CENTRALIZED TOOLTIP POSITIONING
    // =============================================================
    function positionTooltip(el) {
        const rect = el.getBoundingClientRect();
        const bubbleWidth = Math.min(220, window.innerWidth - 16);
        const bubbleHeight = 90;
        const padding = 8;
        const gap = 8;
        const vw = window.innerWidth;

        let centerX = rect.left + rect.width / 2;
        if (centerX - bubbleWidth / 2 < padding) {
            centerX = padding + bubbleWidth / 2;
        } else if (centerX + bubbleWidth / 2 > vw - padding) {
            centerX = vw - padding - bubbleWidth / 2;
        }

        let topY = rect.top - bubbleHeight - gap;
        if (topY < padding) {
            topY = rect.bottom + gap;
        }

        el.style.setProperty('--tt-x', centerX + 'px');
        el.style.setProperty('--tt-y', topY + 'px');
    }

    function wireTooltips() {
        if (document.documentElement.dataset.tooltipsWired === 'true') return;
        document.documentElement.dataset.tooltipsWired = 'true';

        document.addEventListener('mouseover', (e) => {
            const el = e.target.closest('.tooltip');
            if (el) positionTooltip(el);
        });
        document.addEventListener('focusin', (e) => {
            const el = e.target.closest('.tooltip');
            if (el) positionTooltip(el);
        });
        document.addEventListener('touchstart', (e) => {
            const el = e.target.closest('.tooltip');
            if (el) positionTooltip(el);
        }, { passive: true });

        window.addEventListener('scroll', () => {
            document.querySelectorAll('.tooltip:hover, .tooltip:focus').forEach(positionTooltip);
        }, { passive: true });

        window.addEventListener('resize', () => {
            document.querySelectorAll('.tooltip:hover, .tooltip:focus').forEach(positionTooltip);
        });
    }

    // =============================================================
    // 4. GUIDE & THEORY MODAL WIRING + ACCESSIBILITY
    // =============================================================
    function wireTheoryModal() {
        const modal = document.getElementById('theoryModal');
        const btn = document.getElementById('theoryBtn');
        const closeBtn = document.getElementById('closeModal');
        if (!modal || modal.dataset.modalWired === 'true') return;
        modal.dataset.modalWired = 'true';

        modal.setAttribute('role', 'dialog');
        modal.setAttribute('aria-modal', 'true');

        if (btn) {
            btn.addEventListener('click', () => {
                modal.style.display = 'block';
            });
        }
        if (closeBtn) {
            closeBtn.addEventListener('click', () => {
                modal.style.display = 'none';
            });
        }
        window.addEventListener('click', (e) => {
            if (e.target === modal) {
                modal.style.display = 'none';
            }
        });
        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape' && modal.style.display === 'block') {
                modal.style.display = 'none';
            }
        });
    }

    // =============================================================
    // 5. SERVICE WORKER REGISTRATION & SMART UPDATE (PWA)
    // =============================================================
    function renderAppVersion() {
        const footer = document.querySelector('footer');
        if (!footer || footer.dataset.versionRendered === 'true') return;
        footer.dataset.versionRendered = 'true';

        const span = document.createElement('span');
        span.className = 'app-version';
        span.textContent = ` · ${APP_VERSION}`;
        footer.appendChild(span);
    }

    function wireInteractionTracking() {
        if (document.documentElement.dataset.interactionTracked === 'true') return;
        document.documentElement.dataset.interactionTracked = 'true';

        const markInteracted = (e) => {
            if (e && e.isTrusted === true) {
                hasUserInteracted = true;
            }
        };
        document.addEventListener('input', markInteracted, { passive: true });
        document.addEventListener('change', markInteracted, { passive: true });
    }

    function showUpdateBanner() {
        if (document.getElementById('swUpdateBanner') || !document.body) return;

        const btn = document.createElement('button');
        btn.type = 'button';
        btn.id = 'swUpdateBanner';
        btn.className = 'update-banner';
        btn.setAttribute('role', 'status');
        btn.setAttribute('aria-live', 'polite');
        btn.textContent = 'New version ready — Tap to reload';
        btn.addEventListener('click', () => {
            window.location.reload();
        });

        document.body.insertBefore(btn, document.body.firstChild);
    }

    function registerServiceWorker() {
        if (!('serviceWorker' in navigator)) return;

        if (!SELF_SRC) {
            warn('Unable to determine SW path - skipping registration.');
            return;
        }

        // Only treat controllerchange as an update when an older SW already controlled the page
        const hadController = !!navigator.serviceWorker.controller;
        let swReloading = false;

        if (navigator.serviceWorker.addEventListener) {
            navigator.serviceWorker.addEventListener('controllerchange', () => {
                if (!hadController || swReloading) return;

                if (!hasUserInteracted) {
                    swReloading = true;
                    window.location.reload();
                } else {
                    showUpdateBanner();
                }
            });
        }

        // theme.js lives in kalkylatorer/; service-worker.js lives at the app root.
        const swUrl = new URL('../service-worker.js', SELF_SRC).href;

        navigator.serviceWorker.register(swUrl)
            .then(registration => {
                log('ServiceWorker registered. Scope:', registration.scope);
                document.addEventListener('visibilitychange', () => {
                    if (document.visibilityState === 'visible' && typeof registration.update === 'function') {
                        registration.update().catch(() => {});
                    }
                });
            })
            .catch(error => {
                console.error('[App] ServiceWorker registration failed:', error);
            });
    }

    // =============================================================
    // 6. INITIALIZATION
    // =============================================================
    function init() {
        initTheme();
        syncMaxRpmToDom();
        wireTooltips();
        wireTheoryModal();
        renderAppVersion();
        wireInteractionTracking();
        registerServiceWorker();
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }
})();
