'use strict';

/**
 * Meet design (fork-only): the markup and script changes of the redesign, applied on top of
 * upstream client.js so its files stay untouched and merge cleanly.
 *
 * Loaded right after client.js (deferred), so the room markup exists and client.js has defined
 * its globals, but DOMContentLoaded (initClientPeer) has not run yet.
 * Upstream functions are wrapped by reassigning their global name: client.js calls the wrapper.
 * After an upstream merge, check the console: a renamed function or id is reported here.
 */

(() => {
    const missing = [];
    const need = (name, value) => value || missing.push(name);

    // Wrap an upstream global function: after(args, result) runs once it returns (or resolves)
    function wrap(name, after) {
        const upstream = window[name];
        if (!need(`function ${name}`, typeof upstream === 'function')) return;
        window[name] = function (...args) {
            const result = upstream.apply(this, args);
            if (result instanceof Promise) return result.then((value) => (after(args, value), value));
            after(args, result);
            return result;
        };
    }

    /*--------------------------------------------------------------
    # Dark only: no light theme
    --------------------------------------------------------------*/

    delete themeMap.light;
    document.querySelector('#mirotalkTheme option[value="light"]')?.remove();
    document.querySelector('.theme-card[data-theme="light"]')?.remove();

    const upstreamSetTheme = setTheme;
    window.setTheme = function () {
        // A saved index may point to the removed light theme
        if (!themeCustom.keep && !mirotalkTheme.options[lsSettings.theme]) lsSettings.theme = 0;
        return upstreamSetTheme.apply(this, arguments);
    };

    // Flat Meet surfaces instead of gradients
    const flat = (color) => ({
        '--body-bg': color,
        '--msger-bg': color,
        '--msger-private-bg': color,
        '--wb-bg': color,
    });
    const themes = {
        dark: {
            '--body-bg': '#202124',
            '--msger-bg': '#2d2e31',
            '--msger-private-bg': '#2d2e31',
            '--wb-bg': '#1b1c1f',
            '--tab-btn-active': '#414a58',
            '--dd-color': '#8AB4F8',
            '--swal-join-bg': '#315bd6',
            '--toggle-off-bg': '#5f6368',
            '--toggle-on-bg': '#315bd6',
        },
        grey: flat('#2b2e36'),
        green: flat('#12291f'),
        blue: flat('#141f38'),
        red: flat('#2a0f17'),
        purple: flat('#1d1230'),
        orange: flat('#2a190b'),
        yellow: flat('#2b2612'),
    };
    for (const [name, vars] of Object.entries(themes)) if (themeMap[name]) Object.assign(themeMap[name], vars);

    const orangeIcon = document.querySelector('.theme-card[data-theme="orange"] i');
    if (orangeIcon) orangeIcon.className = 'fa-solid fa-carrot';

    /*--------------------------------------------------------------
    # Join page: top bar, video stage with a button dock under it
    --------------------------------------------------------------*/

    const initExitBtn = getId('initExitBtn');
    const initVideoContainer = getId('initVideoContainer');
    if (need('#initUser, #initVideoContainer, #initExitBtn', initUser && initVideoContainer && initExitBtn)) {
        const topbar = document.createElement('div');
        topbar.className = 'init-topbar';
        initExitBtn.className = 'fas fa-arrow-right-from-bracket';
        topbar.append(initExitBtn);

        const stage = document.createElement('div');
        stage.className = 'init-stage';
        stage.innerHTML =
            '<canvas id="initAmbient" class="init-ambient" width="32" height="18" aria-hidden="true"></canvas>';
        const dock = document.createElement('div');
        dock.className = 'init-dock';
        const dockIds = ['initVideoBtn', 'initAudioBtn', 'initScreenShareBtn', 'initVideoMirrorBtn'];
        dockIds.push('initAutoFramingBtn', 'initUsernameEmojiButton');
        dock.append(...dockIds.map(getId).filter(Boolean));
        initVideoContainer.replaceWith(stage);
        stage.append(initVideoContainer, dock);
        stage.before(topbar);
    }

    // Material selects instead of Bootstrap ones
    ['initVideoSelect', 'initBackgroundEffectSelect', 'initMicrophoneSelect', 'initSpeakerSelect'].forEach((id) =>
        getId(id)?.classList.remove('form-select', 'text-light', 'bg-dark')
    );

    document.body.insertAdjacentHTML(
        'beforeend',
        `<template id="tpl-init-header">
            <span class="init-brand">
                <img data-template-attr-src="logo" alt="" />
                <span data-template-html="brandName"></span>
            </span>
            <span class="init-heading">Ready when you are</span>
            <span class="init-room notranslate">
                <i class="fas fa-hashtag" aria-hidden="true"></i>
                <span data-template-text="roomId" dir="auto"></span>
            </span>
        </template>`
    );

    // Pre-join ambient light: a tiny copy of the preview, blurred by CSS, glows behind it
    function startInitAmbient() {
        const canvas = getId('initAmbient');
        const context = canvas?.getContext('2d');
        if (!context) return;
        const timer = setInterval(() => {
            if (!Swal.getPopup()?.contains(initUser)) return clearInterval(timer);
            const isLive = initVideo.readyState >= 2 && initVideo.style.display !== 'none';
            canvas.classList.toggle('is-live', isLive);
            if (isLive) context.drawImage(initVideo, 0, 0, canvas.width, canvas.height);
        }, 150);
    }

    const upstreamFire = Swal.fire;
    Swal.fire = function (options, ...rest) {
        if (options?.customClass?.popup !== 'init-modal-size') return upstreamFire.call(this, options, ...rest);
        const title = renderRoomTemplate('tpl-init-header', {
            text: { roomId },
            html: { brandName: brand.app?.name || 'MiroTalk P2P' },
            attrs: { logo: brand.site?.shortcutIcon || '../images/logo.svg' },
        }).replace(/\n\s*/g, ''); // SweetAlert2 turns newlines in the title into <br>
        const customClass = { container: 'init-page', ...options.customClass };
        const popup = upstreamFire.call(this, { ...options, background: 'transparent', title, customClass }, ...rest);
        startInitAmbient();
        return popup;
    };

    // The design keeps the side by side layout: no stacking when there is no camera
    wrap('initVideoOffShow', () => initUser.classList.remove('is-stacked'));

    /*--------------------------------------------------------------
    # Room: toolbar, tiles, panels
    --------------------------------------------------------------*/

    // Room name and meeting time at the left of the toolbar, chat and people at the right
    if (need('#bottomButtons', bottomButtons)) {
        const roomInfo = document.createElement('div');
        roomInfo.id = 'roomInfo';
        roomInfo.className = 'notranslate';
        roomInfo.innerHTML = '<span id="roomInfoName"></span>';
        roomInfo.firstChild.innerText = roomId;
        bottomButtons.prepend(roomInfo);

        const chatBtn = getId('chatRoomBtn');
        const participantsSplit = getId('participantsSplit');
        if (need('#chatRoomBtn, #participantsSplit', chatBtn && participantsSplit)) {
            const panelButtons = document.createElement('div');
            panelButtons.id = 'panelButtons';
            chatBtn.before(panelButtons);
            panelButtons.append(chatBtn, participantsSplit);
        }
    }

    wrap('loadLocalMedia', () => {
        const time = getId('myCurrentSessionTime');
        if (!time || time.parentElement?.id === 'roomInfo') return;
        time.className = 'notranslate';
        getId('roomInfo')?.append(time);
    });

    // The toolbar spans the whole width (centered by CSS), also when chat or captions are pinned
    Object.assign(buttonsBarPositionMap.horizontal, { '--bottom-btns-left': '0', '--bottom-btns-translate-X': '0%' });
    if (need('function updateButtonsBarPinnedOffset', typeof updateButtonsBarPinnedOffset === 'function')) {
        window.updateButtonsBarPinnedOffset = () => {};
    }

    // Phones: the round buttons keep their shape (upstream forces 10px corners)
    if (need('function restoreSplitButtonsBorderRadius', typeof restoreSplitButtonsBorderRadius === 'function')) {
        window.restoreSplitButtonsBorderRadius = () => {};
    }

    // Live level ring around the mic button, before and after joining (drawn in meet.css)
    let micLevelTimer = null;
    wrap('handleMyVolume', ([data]) => {
        const buttons = [initAudioBtn, audioBtn];
        buttons.forEach((btn) => btn.style.setProperty('--mic-level', data.volume / 100));
        clearTimeout(micLevelTimer);
        micLevelTimer = setTimeout(() => buttons.forEach((btn) => btn.style.removeProperty('--mic-level')), 200);
    });

    // Camera-off tiles take the color of the avatar (same formula as genAvatarSvg)
    function avatarColor(name) {
        const red = Math.pow(name.charCodeAt(0), 7) % 200;
        const green = Math.pow(name.charCodeAt(1) || name.charCodeAt(0), 7) % 200;
        return `rgb(${red}, ${green}, ${(red + green) % 200})`;
    }
    wrap('setPeerAvatarImgName', ([imageId, peerName]) => {
        if (peerName) getId(imageId)?.parentElement?.style.setProperty('--tile-tint', avatarColor(peerName));
    });

    /*--------------------------------------------------------------
    # Tiles glide to their new place (videoGrid.js)
    --------------------------------------------------------------*/

    // Slower layout transition, to match .layout-animating in meet.css
    const upstreamAnimateVideoLayout = window.animateVideoLayout;
    if (need('function animateVideoLayout', typeof upstreamAnimateVideoLayout === 'function')) {
        window.animateVideoLayout = (duration = 400) => upstreamAnimateVideoLayout(duration);
    }

    const TILE_GLIDE_MS = 420;
    const tileRects = new Map(); // tile -> where it was painted last
    let tileGlideRaf = null;
    let tileGlideKey = '';

    // Once per frame, after every layout change made in it
    wrap('resizeVideoMedia', () => {
        if (!tileGlideRaf) tileGlideRaf = requestAnimationFrame(glideTiles);
    });

    /**
     * Tiles glide when someone joins, leaves, is pinned or focused, instead of jumping.
     * Plain resizes only record the positions: there the tiles must follow the window.
     */
    function glideTiles() {
        tileGlideRaf = null;
        const tiles = ['videoMediaContainer', 'videoPinMediaContainer'].flatMap((id) => [
            ...(getId(id)?.children || []),
        ]);
        const key = [isHideALLVideosActive, ...tiles.map((tile) => tile.parentElement.id + tile.id)].join();
        const isGliding = key !== tileGlideKey && !prefersReducedMotion();
        tileGlideKey = key;

        const previous = new Map(tileRects);
        tileRects.clear();
        tiles.forEach((tile) => {
            if (!tile.offsetParent) return; // hidden
            // From the layout, so an animation in progress does not count
            const parent = tile.offsetParent.getBoundingClientRect();
            const width = tile.offsetWidth;
            const height = tile.offsetHeight;
            const x = parent.left + tile.offsetLeft - tile.offsetParent.scrollLeft + width / 2;
            const y = parent.top + tile.offsetTop - tile.offsetParent.scrollTop + height / 2;
            tileRects.set(tile, { x, y, width, height });

            const from = previous.get(tile);
            if (!isGliding || !from || !width || !height) return;
            // Moving a tile to the other container restarts its entrance
            tile.getAnimations().forEach((animation) => animation.cancel());
            const scale = Math.sqrt((from.width * from.height) / (width * height));
            if (Math.abs(from.x - x) < 1 && Math.abs(from.y - y) < 1 && Math.abs(scale - 1) < 0.01) return;
            tile.animate(
                [
                    { translate: `${from.x - x}px ${from.y - y}px`, scale },
                    { translate: '0 0', scale: 1 },
                ],
                { duration: TILE_GLIDE_MS, easing: 'cubic-bezier(0.2, 0, 0, 1)' }
            );
        });
    }

    // Emoji pickers: as many columns as fit
    const UpstreamPicker = window.EmojiMart?.Picker;
    if (need('EmojiMart.Picker', UpstreamPicker)) {
        // Its exports are getters only: replace the whole namespace (a global var)
        window.EmojiMart = {
            ...EmojiMart,
            Picker: function (props) {
                return new UpstreamPicker({ dynamicWidth: true, ...props });
            },
        };
    }

    // A pinned panel that already slid out hides at once, without its closing transition (motion.css)
    const skipTransitions = (element) => element.getAnimations().forEach((animation) => animation.cancel());
    [
        ['finishChatUnpin', () => msgerDraggable],
        ['finishCaptionUnpin', () => captionDraggable],
    ].forEach(([name, panel]) => {
        const upstream = window[name];
        if (!need(`function ${name}`, typeof upstream === 'function')) return;
        window[name] = function (...args) {
            const slidOut = panel().classList.contains('panel-slide-out');
            const result = upstream.apply(this, args);
            if (slidOut) queueMicrotask(() => panel().style.display === 'none' && skipTransitions(panel()));
            return result;
        };
    });

    if (missing.length) console.warn('[meetDesign] upstream changed, not found:', missing.join(', '));
})();
