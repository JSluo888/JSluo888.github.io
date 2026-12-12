'use strict';

(function navigation() {
    const nav = document.querySelector('.nav');
    const menu = nav.querySelector('.menu');
    const links = [...nav.querySelectorAll('.links a, .contact-button')];
    const sections = links.map(link => document.querySelector(link.hash));
    const mobile = matchMedia('(max-width: 48rem)');
    const isOpen = () => menu.getAttribute('aria-expanded') === 'true';
    const close = () => menu.setAttribute('aria-expanded', 'false');
    menu.hidden = false;
    menu.addEventListener('click', () => menu.setAttribute('aria-expanded', String(!isOpen())));
    nav.addEventListener('click', e => { if (e.target.closest('a')) close(); });
    document.addEventListener('keydown', e => {
        if (e.key === 'Escape' && isOpen()) {
            close();
            menu.focus();
        }
    });
    for (const event of ['pointerdown', 'focusin']) {
        document.addEventListener(event, e => { if (!nav.contains(e.target)) close(); });
    }
    mobile.addEventListener('change', close);

    const masthead = nav.closest('.masthead');
    const timeline = document.querySelector('.tl-list');
    const readFraction = n => Math.min(1, Math.max(0, n));
    let scheduled = false;
    function update() {
        scheduled = false;
        const height = document.documentElement.scrollHeight - innerHeight;
        const atEnd = scrollY >= height - 2;
        const track = timeline.getBoundingClientRect();
        const positions = sections.map(s => s.getBoundingClientRect().top);
        const line = nav.offsetHeight + window.innerHeight * .22;
        masthead.style.setProperty('--progress', readFraction(scrollY / Math.max(1, height)));
        timeline.style.setProperty('--progress', readFraction((innerHeight * .58 - track.top) / Math.max(1, track.height)));
        let active = -1;
        for (let i = 0; i < sections.length; i++) {
            // About and news share a row on wide screens.
            if (positions[i] <= line && (positions[i] !== positions[i - 1] || location.hash === links[i].hash)) {
                active = i;
            }
        }
        if (atEnd) active = sections.length - 1;
        links.forEach((link, i) => {
            if (i === active) link.setAttribute('aria-current', 'location');
            else link.removeAttribute('aria-current');
        });
    }
    function schedule() {
        if (!scheduled) {
            scheduled = true;
            requestAnimationFrame(update);
        }
    }
    window.addEventListener('scroll', schedule, {passive:true});
    window.addEventListener('hashchange', schedule);
    window.addEventListener('resize', schedule);
    if ('ResizeObserver' in window) new ResizeObserver(schedule).observe(document.body);
    schedule();
})();

(function photos() {
    const gallery = document.querySelector('.photos');
    const shots = gallery.querySelectorAll('img');
    const choices = gallery.querySelectorAll('button');
    gallery.querySelector('figcaption').hidden = false;
    choices.forEach((button, index) => button.addEventListener('click', () => {
        shots.forEach((photo, j) => {
            photo.hidden = index !== j;
            choices[j].setAttribute('aria-pressed', String(index === j));
        });
    }));
})();

(function research() {
    const section = document.getElementById('research');
    const filters = [...section.querySelectorAll('[data-theme]')];
    const projects = [...section.querySelectorAll('[data-id]')];
    const expand = document.getElementById('tlExpand');
    const status = document.getElementById('tlStatus');
    const empty = document.getElementById('tlEmpty');
    const visible = () => projects.filter(el => !el.hidden);
    const toggle = el => el.querySelector('.tl-toggle');
    const expanded = el => toggle(el).getAttribute('aria-expanded') === 'true';
    const matches = (el, t) => t === 'all' || el.dataset.themes.split(' ').includes(t);
    let theme = 'all';

    function open(el, value) {
        toggle(el).setAttribute('aria-expanded', String(value));
        el.querySelector('.tl-panel').hidden = !value;
    }

    function sync(writeURL) {
        const list = visible();
        const opened = list.filter(expanded);
        const all = list.length > 0 && opened.length === list.length;
        expand.textContent = all ? 'Collapse all' : 'Expand all';
        expand.setAttribute('aria-pressed', String(all));
        expand.hidden = !list.length;
        empty.hidden = !!list.length;
        if (!writeURL) return;
        const params = [];
        if (theme !== 'all') params.push('t=' + theme);
        if (opened.length) params.push('o=' + opened.map(el => el.dataset.id).join(','));
        const hash = '#research' + (params.length ? '?' + params.join('&') : '');
        // Some embedded viewers allow filtering but disallow changing the URL.
        try {
            history.replaceState(null, '', hash);
        } catch (error) {
            if (error.name !== 'SecurityError') throw error;
        }
    }

    function filter(next, restored) {
        theme = next;
        for (const el of projects) {
            el.hidden = !matches(el, theme);
            if (restored) open(el, !el.hidden && restored.includes(el.dataset.id));
            else if (el.hidden) open(el, false);
        }
        filters.forEach(btn => btn.setAttribute('aria-pressed', String(btn.dataset.theme === theme)));
        if (!restored) {
            const count = visible().length;
            status.textContent = count + (count === 1 ? ' project' : ' projects') + ' shown';
        }
        sync(!restored);
    }

    filters.forEach(button => {
        const t = button.dataset.theme;
        button.querySelector('.n').textContent = projects.filter(el => matches(el, t)).length;
        button.addEventListener('click', () => filter(t));
    });
    projects.forEach(el => {
        const button = toggle(el);
        button.disabled = false;
        button.addEventListener('click', () => {
            open(el, !expanded(el));
            sync(true);
        });
        button.addEventListener('keydown', e => {
            const list = visible();
            const index = list.indexOf(el);
            const targets = {Home: 0, End: list.length - 1, ArrowDown: index + 1,
                ArrowUp: index - 1, ArrowLeft: index - 1, ArrowRight: index + 1};
            if (list[targets[e.key]]) {
                e.preventDefault();
                toggle(list[targets[e.key]]).focus();
            }
        });
    });
    expand.addEventListener('click', () => {
        const list = visible();
        const value = !list.every(expanded);
        list.forEach(el => open(el, value));
        sync(true);
    });

    // Restore existing #research?t=spatial&o=sp,be links and back/forward navigation.
    function restore() {
        const match = location.hash.match(/^#research(?:\?(.*))?$/);
        if (!match) return;
        const query = new URLSearchParams(match[1] || '');
        const t = query.get('t');
        filter(filters.some(b => b.dataset.theme === t) ? t : 'all', (query.get('o') || '').split(','));
        if (match[1]) section.scrollIntoView({behavior:'instant'});
    }
    section.querySelector('.tl-bar').hidden = false;
    filter('all', []);
    restore();
    window.addEventListener('hashchange', restore);
    window.addEventListener('load', () => {
        if (location.hash.startsWith('#research?')) section.scrollIntoView({behavior:'instant'});
    }, {once:true});
})();

(function experience() {
    const section = document.getElementById('experience');
    const list = section.querySelector('.experience-tabs');
    const tabs = [...list.querySelectorAll('button')];
    const panels = tabs.map(tab => document.getElementById(tab.getAttribute('aria-controls')));

    function show(index, save) {
        list.style.setProperty('--index', index);
        tabs.forEach((tab, i) => {
            tab.setAttribute('aria-selected', String(i === index));
            tab.tabIndex = i === index ? 0 : -1;
            panels[i].hidden = i !== index;
        });
        if (save) {
            try {
                history.replaceState(null, '', '#' + panels[index].id);
            } catch (error) {
                if (error.name !== 'SecurityError') throw error;
            }
        }
    }
    tabs.forEach((tab, i) => {
        const panel = panels[i];
        panel.setAttribute('role', 'tabpanel');
        panel.setAttribute('aria-labelledby', tab.id);
        panel.tabIndex = 0;
        tab.addEventListener('click', () => show(i, true));
        tab.addEventListener('keydown', event => {
            const count = tabs.length;
            const next = {Home: 0, End: count - 1, ArrowLeft: (i + count - 1) % count,
                ArrowRight: (i + 1) % count}[event.key];
            if (next === undefined) return;
            event.preventDefault();
            tabs[next].focus();
            show(next, true);
        });
    });

    function restore() {
        const index = panels.findIndex(p => '#' + p.id === location.hash);
        if (index < 0) return;
        show(index, false);
        // An anchor in the introduction may reference a hidden panel.
        section.scrollIntoView({block: 'start'});
    }
    list.hidden = false;
    show(0, false);
    restore();
    window.addEventListener('hashchange', restore);
})();

// Keep the system pointer. The trailing ring and card lighting are for mice only.
(function pointerEffects() {
    const enabled = matchMedia('(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)');
    const ring = document.createElement('div');
    ring.className = 'pointer-ring';
    ring.setAttribute('aria-hidden', 'true');
    document.body.append(ring);
    function hide() { ring.classList.remove('visible'); }
    document.addEventListener('pointermove', event => {
        if (!enabled.matches || event.pointerType !== 'mouse') return hide();
        const {clientX: x, clientY: y, target} = event;
        ring.style.transform = 'translate3d(' + x + 'px,' + y + 'px,0)';
        ring.classList.toggle('over', !!target.closest('a,button,summary,.plot'));
        ring.classList.add('visible');
    }, {passive:true});
    document.addEventListener('pointerleave', hide);
    window.addEventListener('blur', hide);
    enabled.addEventListener('change', hide);

    document.querySelectorAll('.roles article').forEach(card => {
        card.addEventListener('pointermove', e => {
            if (!enabled.matches || e.pointerType !== 'mouse') return;
            const rect = card.getBoundingClientRect();
            const x = (e.clientX - rect.left) / rect.width;
            const y = (e.clientY - rect.top) / rect.height;
            card.style.setProperty('--light-x', x * 100 + '%');
            card.style.setProperty('--light-y', y * 100 + '%');
            card.style.setProperty('--tilt-x', (0.5 - y) * 3 + 'deg');
            card.style.setProperty('--tilt-y', (x - 0.5) * 3 + 'deg');
        }, {passive:true});
    });
})();

// Let each section settle into place once. Skip deep links and keyboard focus.
(function reveal() {
    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    if (reduced.matches || !('IntersectionObserver' in window) || !Element.prototype.animate) return;
    const observer = new IntersectionObserver(entries => {
        for (const {target, isIntersecting} of entries) {
            if (!isIntersecting) continue;
            observer.unobserve(target);
            if (reduced.matches || target.matches(':focus-within, :target') ||
                target.getBoundingClientRect().top < innerHeight * .5) continue;
            const frames = target.matches('.portrait')
                ? [{clipPath:'inset(0 0 95% 0 round 14px)'}, {clipPath:'inset(0 round 14px)'}]
                : [{opacity:.25, transform:'translateY(20px)'}, {opacity:1, transform:'none'}];
            target.animate(frames, {duration:660, easing:'cubic-bezier(.2,.72,.23,1)'});
            if (target.id === 'news') target.classList.add('entered');
        }
    });
    document.querySelectorAll('.portrait, #about > div, #news, #research-heading, .tl-bar, .tl-item, #pub-heading, .papers > li, #experience, .connect')
        .forEach(el => observer.observe(el));
})();
