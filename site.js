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

    let scheduled = false;
    function update() {
        scheduled = false;
        const atEnd = window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 2;
        const positions = sections.map(s => s.getBoundingClientRect().top);
        const line = nav.offsetHeight + window.innerHeight * .22;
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
    new ResizeObserver(schedule).observe(document.body);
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
            target.animate([{opacity:.35, transform:'translateY(16px)'}, {opacity:1, transform:'none'}],
                {duration:530, easing:'cubic-bezier(.2,.72,.23,1)'});
        }
    });
    document.querySelectorAll('#about, #news, #research > .wrap, #publications, .resume, .connect')
        .forEach(el => observer.observe(el));
})();
