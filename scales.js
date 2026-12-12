// Geometry adapted from the original tianhaoluo.com multiscale visualization.
// The same points drive the animated view and the software canvas renderer.
(() => {
    'use strict';

    const stages = [
        { name: 'Molecule', phrase: 'world models of molecules', roll: -.94, pitch: 0, yaw: 0, sway: 0, zoom: .97 },
        { name: 'Cell', phrase: 'world models of the cell', roll: -.12, pitch: .50, yaw: -.62, sway: .51, zoom: 1.04 },
        { name: 'Tissue', phrase: 'world models of tissue', roll: -.35, pitch: -.65, yaw: .1, sway: .24, zoom: 1.16 },
        { name: 'Patient', phrase: 'world models of the patient', roll: 0, pitch: .06, yaw: -.12, sway: .91, zoom: .98 }
    ];
    const N = 24000;
    const HOLD = 2.6, MORPH = 1.4;
    const LOOP = (HOLD + MORPH) * stages.length;

    // Use the model clock so rapid clicks, dragging and hidden tabs never
    // leave a second typing timer running against the selected scale.
    function typedPhrase(before, target, seconds) {
        let same = 0;
        while (same < before.length && before[same] === target[same]) same++;
        const erased = Math.floor(seconds / .03);
        if (erased < before.length - same) return before.slice(0, before.length - erased);
        const typing = seconds - (before.length - same) * .03;
        return target.slice(0, same + Math.max(0, Math.floor(typing / .058)));
    }

    function mulberry32(a) {
        return function () {
            a |= 0; a = a + 0x6D2B79F5 | 0;
            let t = Math.imul(a ^ a >>> 15, 1 | a);
            t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
            return ((t ^ t >>> 14) >>> 0) / 4294967296;
        };
    }
    const rnd = mulberry32(20261116);

    // palette (sRGB 0-255) — a brighter blue tracks the signal across scales
    const C = {
        NAVY:  [27, 43, 142],
        ACC:   [26, 82, 216],
        MID:   [76, 144, 252],
        LIGHT: [130, 206, 254],
        PALE:  [188, 215, 255],
        BLUE:  [23, 200, 245]
    };
    const clamp255 = v => v < 0 ? 0 : v > 255 ? 255 : v;
    // pack a colour into one float, with a little per-bead brightness jitter
    function col(c, jitter) {
        const k = 1 + (rnd() - .5) * (jitter || 0);
        return Math.round(clamp255(c[0] * k)) * 65536 + Math.round(clamp255(c[1] * k)) * 256 + Math.round(clamp255(c[2] * k));
    }
    const mixc = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

    // a growing list of beads: x y z size nx ny nz colour  (|n| doubles as occlusion)
    function Cloud() { this.d = []; }
    Cloud.prototype.add = function (x, y, z, s, nx, ny, nz, c) { this.d.push(x, y, z, s, nx, ny, nz, c); };
    Object.defineProperty(Cloud.prototype, 'n', { get() { return this.d.length / 8; } });

    const dir = [0, 0, 0];
    function randDir() {
        const z = rnd() * 2 - 1, a = rnd() * 6.2831853, r = Math.sqrt(1 - z * z);
        dir[0] = r * Math.cos(a); dir[1] = z; dir[2] = r * Math.sin(a);
        return dir;
    }
    const wob = (x, y, z) => Math.sin(x * 3.1 + 1.3) * Math.sin(y * 2.7 + .7) * Math.sin(z * 3.3 + 2.1);

    // which beads carry the signal colour through every stage
    const sigIdx = [], mainIdx = [];
    for (let i = 0; i < N; i++) (rnd() < .036 ? sigIdx : mainIdx).push(i);
    const NS = sigIdx.length, NM = mainIdx.length;

    // Lay a stage's beads onto bead indices. Both sides are ordered top to
    // bottom, so a bead keeps roughly its height between stages and the
    // transitions read as a flow rather than a shuffle.
    function bake(main, sig) {
        const pos = new Float32Array(N * 4), aux = new Float32Array(N * 4);
        function place(cloud, idx) {
            const d = cloud.d, n = idx.length;
            const order = new Array(n);
            for (let i = 0; i < n; i++) order[i] = i;
            order.sort((a, b) => d[b * 8 + 1] - d[a * 8 + 1]);
            for (let k = 0; k < n; k++) {
                const s = order[k] * 8, t = idx[k] * 4;
                pos[t] = d[s]; pos[t + 1] = d[s + 1]; pos[t + 2] = d[s + 2]; pos[t + 3] = d[s + 3];
                aux[t] = d[s + 4]; aux[t + 1] = d[s + 5]; aux[t + 2] = d[s + 6]; aux[t + 3] = d[s + 7];
            }
        }
        place(main, mainIdx); place(sig, sigIdx);
        return { pos, aux };
    }

    // loose beads around a model; most are parked invisible (size 0)
    function dust(M, total, rx, ry, rz, shown, sMin, sMax) {
        while (M.n < total) {
            const d = randDir(), r = Math.cbrt(rnd());
            M.add(d[0] * rx * r, d[1] * ry * r, d[2] * rz * r,
                  rnd() < shown ? sMin + rnd() * (sMax - sMin) : 0, 0, 0, 0, col(C.PALE, .08));
        }
    }

    // Two curved backbones with a dense core, lighter shell, and a spray of
    // free points. Coordinates are in model space, before tilting the helix.
    function genMolecule() {
        const M = new Cloud(), S = new Cloud();
        const pairs = 21, twist = 1.52 * Math.PI * 2;
        const normal = () => Math.sqrt(-2 * Math.log(1 - rnd())) * Math.cos(2 * Math.PI * rnd());
        function strand(u, side) {
            const a = twist * (u - .5) + Math.PI * side + .12;
            const r = .455 + .026 * Math.cos(u * 9);
            return [r * Math.cos(a), (u - .5) * 3.03, r * Math.sin(a)];
        }
        function tint(side, z, haze) {
            const deep = side ? [32, 24, 173] : [6, 52, 190];
            const bright = side ? [101, 126, 254] : [46, 178, 255];
            const base = mixc(deep, bright, Math.max(0, Math.min(1, .44 - z * .95 + normal() * .31)));
            return col(mixc(base, [218, 231, 255], haze), .17);
        }
        for (let i = 0; i < Math.floor(NM * .67); i++) {
            const u = rnd(), side = i % 2;
            const [x, y, z] = strand(u, side);
            const end = Math.pow(Math.abs(2 * u - 1), 9);
            const halo = Math.pow(rnd(), 5);
            const fuzz = .036 + .12 * halo + .115 * end;
            const size = (.004 + .017 * Math.pow(rnd(), 1.6)) * (1.15 - .42 * halo - .67 * end);
            const tone = tint(side, z, Math.min(1, .48 * halo + .67 * end));
            M.add(x + normal()*fuzz, y + normal()*fuzz, z + normal()*fuzz, size, 0, 0, 1, tone);
        }
        function rung(cloud, u, highlight) {
            const [x,y,z] = strand(u, 0);
            const v = rnd() * 2 - 1;
            const k = rnd() ** 4, width = .008 + .027 * k;
            const color = highlight ? col([31, 108, 245], .25) : tint(v > 0 ? 0 : 1, z*v, .18 + .54*k);
            cloud.add(x*v + normal()*width, y + normal()*width, z*v + normal()*width,
                      .005 + rnd() ** 1.5 * .013, 0, 0, 1, color);
        }
        while (M.n < NM * .865) {
            const i = Math.floor(rnd() * pairs);
            if (Math.abs(i - 10) > 1) rung(M, (i + .5) / pairs, false);
        }
        while (S.n < NS) rung(S, (9.5 + Math.floor(rnd() * 3)) / pairs, true);
        while (M.n < NM) {
            const [x, y, z] = strand(rnd(), rnd() > .5 ? 1 : 0);
            const k = .08 + rnd() ** 1.7 * .37;
            M.add(x+normal()*k, y+normal()*k, z+normal()*k,
                  .0025 + .021 * rnd() ** 5, 0, 0, 1, tint(rnd() > .5, z, .15 + rnd() * .8));
        }
        return bake(M, S);
    }

    // ── Cell: a cell with one octant cut away ──
    function genCell() {
        const M = new Cloud(), S = new Cloud();
        const RC = .92, CX = -.05, CY = -.2, CZ = -.05;       // corner of the cut
        const NX = .1, NY = -.02, NZ = .1, RN = .34;          // nucleus
        const cut = (x, y, z) => x > CX && y > CY && z > CZ;
        let t = 0;
        const q = f => (t += Math.floor(NM * f));

        q(.32);                                               // outer membrane
        while (M.n < t) {
            const d = randDir(), r = RC * (1 + .03 * wob(d[0] * 2, d[1] * 2, d[2] * 2));
            const x = d[0] * r, y = d[1] * r, z = d[2] * r;
            if (cut(x, y, z)) continue;
            M.add(x, y, z, .021 + rnd() * .007, d[0], d[1], d[2],
                  col(mixc(C.ACC, C.MID, .5 + .5 * wob(d[0] * 4, d[1] * 4, d[2] * 4)), .16));
        }
        q(.1);                                                // its inner face, seen through the cut
        while (M.n < t) {
            const d = randDir(), r = RC * .94, x = d[0] * r, y = d[1] * r, z = d[2] * r;
            if (cut(x, y, z)) continue;
            M.add(x, y, z, .02, -d[0] * .7, -d[1] * .7, -d[2] * .7, col(C.LIGHT, .1));
        }
        q(.045);                                              // the cut edge of the membrane
        while (M.n < t) {
            const ax = Math.floor(rnd() * 3), p = [(rnd() * 2 - 1) * RC, (rnd() * 2 - 1) * RC, (rnd() * 2 - 1) * RC];
            p[ax] = [CX, CY, CZ][ax];
            const r = Math.hypot(p[0], p[1], p[2]);
            if (r > RC || r < RC * .93) continue;
            if ((ax !== 0 && p[0] < CX) || (ax !== 1 && p[1] < CY) || (ax !== 2 && p[2] < CZ)) continue;
            M.add(p[0], p[1], p[2], .02, ax === 0 ? 1 : 0, ax === 1 ? 1 : 0, ax === 2 ? 1 : 0, col(C.PALE, .06));
        }
        q(.14);                                               // nucleus, also opened
        while (M.n < t) {
            const d = randDir(), r = RN * (1 + .035 * wob(d[0] * 5, d[1] * 5, d[2] * 5));
            if (d[0] > 0 && d[1] > 0 && d[2] > 0) continue;
            M.add(NX + d[0] * r, NY + d[1] * r, NZ + d[2] * r, .02 + rnd() * .005, d[0], d[1], d[2], col(C.NAVY, .2));
        }
        q(.04);                                               // nucleus cut faces
        while (M.n < t) {
            const ax = Math.floor(rnd() * 3), a = rnd() * RN, b = rnd() * RN, r = Math.hypot(a, b);
            if (r > RN || r < .12) continue;
            const p = [a, a, b]; p[ax] = 0; if (ax === 0) { p[1] = a; p[2] = b; } else if (ax === 1) { p[0] = a; p[2] = b; } else { p[0] = a; p[1] = b; }
            M.add(NX + p[0], NY + p[1], NZ + p[2], .018, (ax === 0) * .85, (ax === 1) * .85, (ax === 2) * .85, col([52, 72, 126], .14));
        }
        q(.1);                                                // endoplasmic reticulum: wavy shells
        while (M.n < t) {
            const d = randDir();
            if (Math.abs(d[1]) > .6) continue;
            const k = Math.floor(rnd() * 3);
            const r = RN + .075 + k * .055 + .012 * Math.sin(9 * Math.atan2(d[2], d[0]) + k * 2);
            const x = d[0] * r, y = d[1] * r, z = d[2] * r;
            if (x > -.07 && y > -.07 && z > -.07) continue;   // keep the view into the nucleus open
            if (Math.hypot(NX + x, NY + y, NZ + z) > RC * .9) continue;
            M.add(NX + x, NY + y, NZ + z, .015, d[0] * .9, d[1] * .9, d[2] * .9, col(C.LIGHT, .12));
        }
        // mitochondria and vesicles: scattered through the cytoplasm
        const bodies = [];
        function freeSpot(minR, maxR, gap) {
            for (let tries = 0; tries < 400; tries++) {
                const d = randDir(), r = RC * (minR + rnd() * (maxR - minR));
                const p = [d[0] * r, d[1] * r, d[2] * r];
                if (Math.hypot(p[0] - NX, p[1] - NY, p[2] - NZ) < RN + .2) continue;
                if (bodies.some(b => Math.hypot(p[0] - b[0], p[1] - b[1], p[2] - b[2]) < gap)) continue;
                bodies.push(p); return p;
            }
            return [0, -.6, 0];
        }
        const mito = [];
        for (let i = 0; i < 9; i++) { const c = freeSpot(.5, .78, .26), d = randDir(); mito.push([c[0], c[1], c[2], d[0], d[1], d[2]]); }
        q(.11);
        while (M.n < t) {
            const m = mito[Math.floor(rnd() * mito.length)], hl = .095, r = .05;
            const s = (rnd() * 2 - 1) * (hl + r);
            let px, py, pz, nx, ny, nz;
            if (Math.abs(s) <= hl) {                          // side
                const d = randDir(), k = d[0] * m[3] + d[1] * m[4] + d[2] * m[5];
                nx = d[0] - k * m[3]; ny = d[1] - k * m[4]; nz = d[2] - k * m[5];
                const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
                px = m[0] + m[3] * s + nx * r; py = m[1] + m[4] * s + ny * r; pz = m[2] + m[5] * s + nz * r;
            } else {                                          // cap
                const d = randDir(), sg = s > 0 ? 1 : -1;
                if ((d[0] * m[3] + d[1] * m[4] + d[2] * m[5]) * sg < 0) { d[0] = -d[0]; d[1] = -d[1]; d[2] = -d[2]; }
                nx = d[0]; ny = d[1]; nz = d[2];
                px = m[0] + m[3] * hl * sg + nx * r; py = m[1] + m[4] * hl * sg + ny * r; pz = m[2] + m[5] * hl * sg + nz * r;
            }
            const band = Math.floor((s + hl + r) / .034) % 2;
            M.add(px, py, pz, .016, nx, ny, nz, col(band ? C.MID : C.LIGHT, .1));
        }
        const ves = [];
        for (let i = 0; i < 14; i++) { const c = freeSpot(.42, .84, .15); ves.push([c[0], c[1], c[2], .03 + rnd() * .028]); }
        q(.045);
        while (M.n < t) {
            const v = ves[Math.floor(rnd() * ves.length)], d = randDir();
            M.add(v[0] + d[0] * v[3], v[1] + d[1] * v[3], v[2] + d[2] * v[3], .014, d[0], d[1], d[2], col(C.PALE, .1));
        }
        while (M.n < NM) {                                    // cytoplasm
            const d = randDir(), r = RC * .9 * Math.cbrt(rnd());
            const x = d[0] * r, y = d[1] * r, z = d[2] * r;
            if (Math.hypot(x - NX, y - NY, z - NZ) < RN + .02) continue;
            M.add(x, y, z, rnd() < .4 ? .006 + rnd() * .007 : 0, 0, 0, 0, col(C.PALE, .08));
        }
        while (S.n < NS) {                                    // nucleolus: the signal
            const d = randDir(), r = .122 * (rnd() < .75 ? 1 : Math.cbrt(rnd()));
            S.add(NX + d[0] * r, NY + d[1] * r, NZ + d[2] * r, .022, d[0], d[1], d[2], col(C.BLUE, .16));
        }
        return bake(M, S);
    }

    // ── Tissue: a tissue core — cell borders, nuclei, gland lumens, a tumour focus ──
    function genTissue() {
        const M = new Cloud(), S = new Cloud();
        const RT = .98;
        const edge = a => RT * (1 + .05 * Math.sin(3 * a + 1) + .03 * Math.sin(5 * a + 2.2));
        const LUM = [[-.36, .3, .17], [.28, -.42, .2], [-.3, -.44, .11]];
        const TUM = [.36, .3, .3];
        const und = (x, y) => .05 * Math.sin(2.2 * x + .5) * Math.cos(1.8 * y - .3);
        const lum = (x, y) => { let m = 9; for (const l of LUM) m = Math.min(m, Math.hypot(x - l[0], y - l[1]) - l[2]); return m; };
        const rim = (x, y) => edge(Math.atan2(y, x)) - Math.hypot(x, y);      // > 0 inside

        const cx = [], cy = [];
        for (let tries = 0; tries < 9000; tries++) {
            const x = (rnd() * 2 - 1) * 1.1, y = (rnd() * 2 - 1) * 1.1;
            if (rim(x, y) < .04 || lum(x, y) < .04) continue;
            let ok = true;
            for (let i = 0; i < cx.length; i++) if (Math.hypot(x - cx[i], y - cy[i]) < .118) { ok = false; break; }
            if (ok) { cx.push(x); cy.push(y); }
        }
        const nc = cx.length, tumour = [], normal = [];
        for (let i = 0; i < nc; i++) (Math.hypot(cx[i] - TUM[0], cy[i] - TUM[1]) < TUM[2] ? tumour : normal).push(i);

        let t = Math.floor(NM * .46);                         // cell borders (Voronoi edges)
        while (M.n < t) {
            const x = (rnd() * 2 - 1) * 1.1, y = (rnd() * 2 - 1) * 1.1, e = rim(x, y), l = lum(x, y);
            if (e < 0 || l < 0) continue;
            let d1 = 9, d2 = 9;
            for (let i = 0; i < nc; i++) { const d = Math.hypot(x - cx[i], y - cy[i]); if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) d2 = d; }
            const outer = e < .014 || l < .014;
            if (!outer && d2 - d1 > .012) continue;
            M.add(x, y, und(x, y) + (rnd() - .5) * .008, outer ? .016 : .0125, 0, 0, 1, col(outer ? C.MID : C.LIGHT, .14));
        }
        function nucleus(cloud, i, count, rn, c) {
            const k = .85 + rnd() * .35;
            for (let j = 0; j < count; j++) {
                const d = randDir();
                if (d[1] < -.25) d[1] = -d[1];
                const x = cx[i] + d[0] * rn * k, y = cy[i] + d[2] * rn / k;
                cloud.add(x, y, und(x, y) + .012 + d[1] * rn * .62, .0135, d[0], d[2], Math.max(d[1], .1) + .35, col(c, .2));
            }
        }
        const perN = Math.floor(NM * .36 / normal.length);
        for (const i of normal) nucleus(M, i, perN, .034, C.NAVY);
        const perT = Math.floor(NS / Math.max(tumour.length, 1));
        for (const i of tumour) nucleus(S, i, perT, .047, C.BLUE);
        while (S.n < NS) nucleus(S, tumour[Math.floor(rnd() * tumour.length)] || 0, 1, .047, C.BLUE);
        while (M.n < NM) {                                    // cytoplasm
            const x = (rnd() * 2 - 1) * 1.1, y = (rnd() * 2 - 1) * 1.1;
            if (rim(x, y) < 0 || lum(x, y) < 0) continue;
            M.add(x, y, und(x, y) - .006, rnd() < .85 ? .011 : 0, 0, 0, 1, col(C.PALE, .08));
        }
        return bake(M, S);
    }

    // ── Patient: a patient — beads on the surface of a signed-distance figure ──
    function genPatient() {
        const M = new Cloud(), S = new Cloud();
        // round cones: ax ay az  bx by bz  r1 r2   (limbs are mirrored below)
        const cones = [[0, .72, 0, 0, .8, .01, .052, .048], [-.2, .68, 0, .2, .68, 0, .068, .068]];
        const side = [
            [.26, .66, 0, .33, .34, -.01, .058, .046], [.33, .34, -.01, .4, .05, .04, .044, .032], [.4, .05, .04, .43, -.07, .06, .038, .028],
            [.1, .02, 0, .115, -.47, .01, .088, .06], [.115, -.47, .01, .12, -.94, -.01, .06, .04], [.12, -.99, 0, .135, -1.015, .13, .042, .03]
        ];
        for (const s of side) { cones.push(s); cones.push([-s[0], s[1], s[2], -s[3], s[4], s[5], s[6], s[7]]); }
        // ellipsoids: cx cy cz  rx ry rz
        const ells = [[0, .91, .01, .105, .135, .12], [0, .5, 0, .2, .22, .12], [0, .26, 0, .165, .2, .105], [0, .06, 0, .19, .13, .115]];
        const K = .05;
        function sdf(x, y, z) {
            let d = 9;
            for (let i = 0; i < cones.length; i++) {
                const c = cones[i];
                const bax = c[3] - c[0], bay = c[4] - c[1], baz = c[5] - c[2];
                const l2 = bax * bax + bay * bay + baz * baz, rr = c[6] - c[7], a2 = l2 - rr * rr, il2 = 1 / l2;
                const pax = x - c[0], pay = y - c[1], paz = z - c[2];
                const yy = pax * bax + pay * bay + paz * baz, zz = yy - l2;
                const vx = pax * l2 - bax * yy, vy = pay * l2 - bay * yy, vz = paz * l2 - baz * yy;
                const x2 = vx * vx + vy * vy + vz * vz, y2 = yy * yy * l2, z2 = zz * zz * l2;
                const k = Math.sign(rr) * rr * rr * x2;
                let v;
                if (Math.sign(zz) * a2 * z2 > k) v = Math.sqrt(x2 + z2) * il2 - c[7];
                else if (Math.sign(yy) * a2 * y2 < k) v = Math.sqrt(x2 + y2) * il2 - c[6];
                else v = (Math.sqrt(x2 * a2 * il2) + yy * rr) * il2 - c[6];
                const h = Math.max(K - Math.abs(d - v), 0) / K; d = Math.min(d, v) - h * h * K * .25;
            }
            for (let i = 0; i < ells.length; i++) {
                const e = ells[i], px = x - e[0], py = y - e[1], pz = z - e[2];
                const k0 = Math.hypot(px / e[3], py / e[4], pz / e[5]);
                const k1 = Math.hypot(px / (e[3] * e[3]), py / (e[4] * e[4]), pz / (e[5] * e[5]));
                const v = k1 > 0 ? k0 * (k0 - 1) / k1 : -Math.min(e[3], e[4], e[5]);
                const h = Math.max(K - Math.abs(d - v), 0) / K; d = Math.min(d, v) - h * h * K * .25;
            }
            return d;
        }
        // pick a part in proportion to its area, start on it, then walk onto the blended surface
        const parts = [];
        let total = 0;
        for (const c of cones) { const w = (c[6] + c[7]) * (Math.hypot(c[3] - c[0], c[4] - c[1], c[5] - c[2]) + c[6] + c[7]); parts.push([0, c, total += w]); }
        for (const e of ells) { const w = 4 * Math.pow((Math.pow(e[3] * e[4], 1.6) + Math.pow(e[3] * e[5], 1.6) + Math.pow(e[4] * e[5], 1.6)) / 3, 1 / 1.6); parts.push([1, e, total += w]); }
        const E = .002, g = [0, 0, 0];
        const nBody = Math.floor(NM * .66);
        let guard = 0;
        while (M.n < nBody && guard++ < nBody * 6) {
            const pick = rnd() * total;
            let part = parts[parts.length - 1];
            for (const p of parts) if (pick <= p[2]) { part = p; break; }
            const d = randDir(), c = part[1];
            let x, y, z;
            if (part[0] === 0) { const u = rnd(), r = c[6] + (c[7] - c[6]) * u; x = c[0] + (c[3] - c[0]) * u + d[0] * r; y = c[1] + (c[4] - c[1]) * u + d[1] * r; z = c[2] + (c[5] - c[2]) * u + d[2] * r; }
            else { x = c[0] + d[0] * c[3]; y = c[1] + d[1] * c[4]; z = c[2] + d[2] * c[5]; }
            let v = 0;
            for (let it = 0; it < 5; it++) {
                v = sdf(x, y, z);
                g[0] = sdf(x + E, y, z) - sdf(x - E, y, z); g[1] = sdf(x, y + E, z) - sdf(x, y - E, z); g[2] = sdf(x, y, z + E) - sdf(x, y, z - E);
                const l = Math.hypot(g[0], g[1], g[2]) || 1; g[0] /= l; g[1] /= l; g[2] /= l;
                x -= v * g[0]; y -= v * g[1]; z -= v * g[2];
            }
            if (Math.abs(sdf(x, y, z)) > .004) continue;
            const tone = rnd();
            M.add(x, y, z, .015 + rnd() * .006, g[0], g[1], g[2], col(tone < .55 ? C.MID : tone < .8 ? C.LIGHT : C.ACC, .16));
        }
        const rings = Math.floor(NM * .8);                    // a base to stand on
        while (M.n < rings) {
            const k = Math.floor(rnd() * 3), a = rnd() * 6.2831853, r = .34 + k * .15 + (rnd() - .5) * .008;
            M.add(Math.cos(a) * r, -1.07, Math.sin(a) * r, .011, 0, .9, 0, col(k === 1 ? C.LIGHT : C.PALE, .08));
        }
        dust(M, NM, .85, 1.15, .6, .22, .006, .014);
        const LX = .07, LY = .52, LZ = .088;                   // lesion: the signal
        while (S.n < NS) {
            const d = randDir(), r = .054 * (rnd() < .8 ? 1 : Math.cbrt(rnd()));
            S.add(LX + d[0] * r, LY + d[1] * r, LZ + d[2] * r, .02, d[0], d[1], d[2], col(C.BLUE, .16));
        }
        return bake(M, S);
    }

    // row-major 3x3 helpers
    const mul = (a, b) => {
        const o = new Float32Array(9);
        for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++)
            o[r * 3 + c] = a[r * 3] * b[c] + a[r * 3 + 1] * b[3 + c] + a[r * 3 + 2] * b[6 + c];
        return o;
    };
    const rx = a => { const c = Math.cos(a), s = Math.sin(a); return [1, 0, 0, 0, c, -s, 0, s, c]; };
    const ry = a => { const c = Math.cos(a), s = Math.sin(a); return [c, 0, s, 0, 1, 0, -s, 0, c]; };
    const rz = a => { const c = Math.cos(a), s = Math.sin(a); return [c, -s, 0, s, c, 0, 0, 0, 1]; };
    function pose(i, t, yaw = 0, pitch = 0) {
        const s = stages[i];
        // Two full turns of the helix per cycle. Roll the tissue section
        // about its own normal and rock the cell to reveal its interior.
        const phase = 2 * Math.PI * t / LOOP;
        const angle = s.yaw + yaw + (i === 0 ? 2*phase : s.sway * Math.sin(3*phase));
        const tilt = s.pitch + pitch + (i === 1 || i === 2 ? .19 * Math.sin(2*phase) : 0);
        const rotation = mul(rz(s.roll), mul(rx(tilt), ry(angle)));
        return i === 2 ? mul(rotation, rz(phase)) : rotation;
    }

    const generators = [genMolecule, genCell, genTissue, genPatient];
    const clouds = [];
    function points(i) {
        return clouds[i] ||= generators[i]();
    }

    // Same camera and point identities on both renderers. A reusable color
    // buffer and depth test avoid thousands of canvas path calls per frame.
    function makeCanvasRenderer(ctx) {
        let surface, depth;
        const seeds = Float32Array.from({length:N}, (_, i) => (i * .61803399) % 1);
        const drift = Float32Array.from({length:N}, (_, i) => Math.sin(i * 31));
        const lerp = (a, b, t) => a + (b - a) * t;
        function channel(a, b, shift, t, light, fog) {
            const c = lerp((a >> shift) & 255, (b >> shift) & 255, t) * light;
            return lerp(c, 251, fog);
        }
        return (from, to, time, progress, yaw, pitch, scatter = 0) => {
            const {width, height} = ctx.canvas;
            if (surface?.width !== width || surface.height !== height) {
                surface = ctx.createImageData(width, height);
                depth = new Float32Array(width * height);
            }
            const pixels = surface.data;
            pixels.fill(0);
            depth.fill(-Infinity);
            const {pos:a, aux:ca} = points(from);
            const {pos:b, aux:cb} = points(to);
            const A = pose(from, time, yaw, pitch), B = pose(to, time, yaw, pitch);
            const zoomA = stages[from].zoom, zoomB = stages[to].zoom;
            for (let i = 0; i < N; i++) {
                const k = 4*i;
                const phase = Math.min(1, Math.max(0, 1.32 * progress - .32 * seeds[i]));
                const t = phase * phase * (3 - 2 * phase);
                const arc = (t === 1 || t === 0) ? 0 : Math.sin(Math.PI * t);
                const angle = (seeds[i] - .5) * (arc * 1.65 + scatter * 2.8);
                const c = Math.cos(angle), s = Math.sin(angle);
                const ax=a[k], ay=a[k+1], az=a[k+2], bx=b[k], by=b[k+1], bz=b[k+2];
                const x = lerp((ax*A[0]+ay*A[1]+az*A[2])*zoomA, (bx*B[0]+by*B[1]+bz*B[2])*zoomB, t);
                const y = lerp((ax*A[3]+ay*A[4]+az*A[5])*zoomA, (bx*B[3]+by*B[4]+bz*B[5])*zoomB, t);
                const z = lerp((ax*A[6]+ay*A[7]+az*A[8])*zoomA, (bx*B[6]+by*B[7]+bz*B[8])*zoomB, t) + arc * .27 * drift[i];
                const scale = width / 3.44 / (1 - .09*z);
                const px = width/2 + (x*c - y*s + scatter * (seeds[i] - .5) * 3.6)*scale;
                const py = height/2 - (x*s + y*c + scatter * drift[i]) * scale;
                const d = scale * lerp(a[k+3]*zoomA, b[k+3]*zoomB, t) * (1 - arc * .18) * (1 - .8 * scatter);
                if (d <= .12 || px < 0 || py < 0 || px >= width || py >= height) continue;
                const normalA = ca[k]*A[6]+ca[k+1]*A[7]+ca[k+2]*A[8];
                const normalB = cb[k]*B[6]+cb[k+1]*B[7]+cb[k+2]*B[8];
                const light = .81 + .23 * lerp(normalA, normalB, t);
                const fog = Math.min(.45, Math.max(0, -.51 * z));
                const r = channel(ca[k+3],cb[k+3],16,t,light,fog);
                const g = channel(ca[k+3],cb[k+3],8,t,light,fog);
                const bColor = channel(ca[k+3],cb[k+3],0,t,light,fog);
                const rim = d*.5 + .5;
                const xMax = Math.min(width-1, Math.floor(px + d*.5));
                const yMax = Math.min(height-1, Math.floor(py + d*.5));
                for (let v = Math.max(0, Math.floor(py - d*.5)); v <= yMax; v++) {
                    const dy = v+.5-py;
                    for (let u = Math.max(0, Math.floor(px - d*.5)); u <= xMax; u++) {
                        const n = v*width + u;
                        if (depth[n] >= z) continue;
                        const dx = u+.5-px;
                        const alpha = Math.min(1, rim - Math.sqrt(dx*dx + dy*dy)) * Math.min(d, 1);
                        if (alpha < .025) continue;
                        const offset = n*4;
                        const total = alpha + pixels[offset+3] / 255 * (1 - alpha);
                        const weight = alpha / total;
                        pixels[offset] = lerp(pixels[offset], r, weight);
                        pixels[offset+1] = lerp(pixels[offset+1], g, weight);
                        pixels[offset+2] = lerp(pixels[offset+2], bColor, weight);
                        pixels[offset+3] = total * 255;
                        depth[n] = z;
                    }
                }
            }
            ctx.putImageData(surface, 0, 0);
        };
    }

    // GPU rendering is confined to the figure. Each buffer holds one model.
    // Use a row vector in the shader because pose() returns row-major data.
    function makeRenderer(gl) {
        const program = gl.createProgram();
        function attach(type, source) {
            const shader = gl.createShader(type);
            gl.shaderSource(shader, source);
            gl.compileShader(shader);
            if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
                throw new Error(gl.getShaderInfoLog(shader));
            }
            gl.attachShader(program, shader);
            gl.deleteShader(shader);
        }
        attach(gl.VERTEX_SHADER, `#version 300 es
            precision highp float;
            layout(location=0) in vec4 posA;
            layout(location=1) in vec4 auxA;
            layout(location=2) in vec4 posB;
            layout(location=3) in vec4 auxB;
            uniform mat3 rotA, rotB;
            uniform vec2 size, zoom;
            uniform float blend, scatter;
            out vec3 color;
            out float diameter;
            vec3 unpackColor(float packedColor) {
                vec3 bytes = floor(packedColor / vec3(65536., 256., 1.));
                return mod(bytes, 256.) / 255.;
            }
            void main() {
                float seed = fract(float(gl_VertexID) * .61803399);
                float t = smoothstep(0., 1., blend * 1.32 - .32 * seed);
                vec3 p = mix((posA.xyz * rotA) * zoom.x, (posB.xyz * rotB) * zoom.y, t);
                float arc = sin(t * 3.14159265);
                float angle = (seed - .5) * (arc * 1.65 + scatter * 2.8);
                p.xy = mat2(cos(angle), sin(angle), -sin(angle), cos(angle)) * p.xy;
                float drift = sin(float(gl_VertexID) * 31.);
                p.xy += scatter * vec2((seed - .5) * 3.6, drift);
                p.z += arc * .27 * drift;
                float depth = mix((auxA.xyz * rotA).z, (auxB.xyz * rotB).z, t);
                color = mix(unpackColor(auxA.w), unpackColor(auxB.w), t) * (.81 + .23 * depth);
                color = mix(color, vec3(.975,.99,1.), clamp(-.51 * p.z, 0., .45));
                float scale = size.x / 3.44 / (1. - .09 * p.z);
                diameter = scale * mix(posA.w * zoom.x, posB.w * zoom.y, t) * (1. - arc * .18) * (1. - .8 * scatter);
                gl_PointSize = max(1., diameter);
                gl_Position = vec4(p.xy * scale * 2. / size, -p.z * .35, 1.);
            }`);
        attach(gl.FRAGMENT_SHADER, `#version 300 es
            precision highp float;
            in vec3 color;
            in float diameter;
            out vec4 result;
            void main() {
                float r = length(gl_PointCoord - .5) * max(1., diameter);
                float alpha = smoothstep(-.5, .5, diameter * .5 - r) * min(diameter, 1.);
                if (alpha < .02) discard;
                result = vec4(color * alpha, alpha);
            }`);
        gl.linkProgram(program);
        if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
            throw new Error(gl.getProgramInfoLog(program));
        }
        gl.useProgram(program);
        const loc = name => gl.getUniformLocation(program, name);
        const rotA = loc('rotA'), rotB = loc('rotB'), size = loc('size');
        const zoom = loc('zoom'), blend = loc('blend'), spread = loc('scatter');
        const buffers = [];
        function bind(i, offset) {
            if (!buffers[i]) {
                const {pos, aux} = points(i);
                buffers[i] = [pos, aux].map(data => {
                    const buffer = gl.createBuffer();
                    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
                    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
                    return buffer;
                });
            }
            buffers[i].forEach((buffer, j) => {
                gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
                gl.enableVertexAttribArray(offset + j);
                gl.vertexAttribPointer(offset + j, 4, gl.FLOAT, false, 0, 0);
            });
        }
        gl.enable(gl.DEPTH_TEST);
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        return (from, to, t, progress, yaw, pitch, scatter = 0) => {
            bind(from, 0);
            bind(to, 2);
            gl.viewport(0, 0, gl.canvas.width, gl.canvas.height);
            gl.uniform2f(size, gl.canvas.width, gl.canvas.height);
            gl.uniformMatrix3fv(rotA, false, pose(from, t, yaw, pitch));
            gl.uniformMatrix3fv(rotB, false, pose(to, t, yaw, pitch));
            gl.uniform2f(zoom, stages[from].zoom, stages[to].zoom);
            gl.uniform1f(blend, progress);
            gl.uniform1f(spread, scatter);
            gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
            gl.drawArrays(gl.POINTS, 0, N);
        };
    }

    const figure = document.getElementById('model');
    let canvas = figure.querySelector('canvas');
    const plot = figure.querySelector('.plot');
    const controls = [...figure.querySelectorAll('[data-scale]')];
    const play = document.getElementById('play');
    const cycle = document.getElementById('cycle');
    const ring = play.querySelector('circle');
    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    let render, software = false, frameId = 0, visible = true;
    let from = 0, active = 0, time = 0, progress = 1, elapsed = 0, last = null;
    let playing = !reduced.matches, drag = null, yaw = 0, pitch = 0;
    let scatter = 0, spreadTarget = 0;
    let lookX = 0, lookY = 0, targetX = 0, targetY = 0;
    let previousText = '', typeStart = .2;

    function updatePhrase() {
        const target = stages[active].phrase;
        const value = typeStart === null ? target
            : typedPhrase(previousText, target, Math.max(0, time - typeStart));
        if (cycle.textContent !== value) cycle.textContent = value;
        if (value === target) typeStart = null;
    }

    // Scatter as the plot itself passes behind the header. On a phone the
    // introduction scrolls away first, so the model stays intact in view.
    function updateSpread() {
        const rect = plot.getBoundingClientRect();
        spreadTarget = !rect.height || reduced.matches ? 0
            : Math.min(1, Math.max(0, (54 - rect.top) / (rect.height * .75)));
    }
    function draw() {
        render(from, active, time, progress, yaw + lookX, pitch + lookY, scatter);
        updatePhrase();
        const fraction = progress < 1 ? progress : elapsed / HOLD;
        ring.style.strokeDashoffset = String(1 - fraction);
    }
    function resize() {
        updateSpread();
        const w = Math.round(Math.min(software ? 880 : 1440, plot.clientWidth * 2));
        if (!w || (canvas.width === w && figure.classList.contains('ready'))) return;
        canvas.width = w;
        canvas.height = Math.round(w * .75);
        draw();
    }
    function wake() {
        if (!frameId && playing && visible && !document.hidden && !drag) {
            frameId = requestAnimationFrame(frame);
        }
    }
    function frame(now) {
        frameId = 0;
        if (!visible || !playing || document.hidden || drag) return;
        const dt = last === null ? 0 : Math.min(.1, (now - last) / 1000);
        if (last !== null && dt < (software ? .031 : .015)) { wake(); return; }
        last = now;
        time += dt;
        scatter += (spreadTarget - scatter) * Math.min(1, dt * 9);
        lookX += (targetX - lookX) * Math.min(1, dt * 5);
        lookY += (targetY - lookY) * Math.min(1, dt * 5);
        if (progress < 1) {
            const next = progress + dt / MORPH;
            progress = Math.min(1, next);
            if (next >= 1) {
                from = active;
                elapsed = (next - 1) * MORPH;
            }
        } else {
            elapsed += dt;
            if (elapsed >= HOLD) {
                const overflow = elapsed - HOLD;
                select((active + 1) % stages.length);
                progress = overflow / MORPH;
            }
        }
        draw();
        wake();
    }
    function setPlaying(value) {
        playing = value;
        last = null;
        if (!playing) {
            typeStart = null;
            if (scatter) {
                scatter = 0;
                draw();
            }
        }
        cycle.classList.toggle('typing', playing);
        updatePhrase();
        play.setAttribute('aria-label', value ? 'Pause animation' : 'Play animation');
        play.dataset.playing = String(value);
        wake();
    }
    function select(i) {
        if (i === active && progress === 1) {
            elapsed = 0;
            return;
        }
        // A paused diagram stays paused during inspection. Manual selection
        // during playback keeps the automatic sequence running.
        from = playing && i !== active ? active : i;
        previousText = cycle.textContent;
        typeStart = playing ? time : null;
        active = i;
        progress = from === active ? 1 : 0;
        elapsed = yaw = pitch = 0;
        controls.forEach((b, j) => b.setAttribute('aria-pressed', String(i === j)));
        canvas.setAttribute('aria-label', stages[i].name + ' particle model');
        if (!playing) draw();
        wake();
    }

    function fallback() {
        // A canvas can have only one context type. Replace it without losing
        // the current stage, camera, playback state or animation clock.
        const replacement = canvas.cloneNode(false);
        canvas.replaceWith(replacement);
        canvas = replacement;
        software = true;
        render = makeCanvasRenderer(canvas.getContext('2d'));
        if (figure.classList.contains('ready')) {
            resize();
            draw();
            wake();
        }
    }
    try {
        const gl = canvas.getContext('webgl2', {antialias: false, alpha: true});
        if (!gl) fallback();
        else {
            render = makeRenderer(gl);
            canvas.addEventListener('webglcontextlost', fallback, {once:true});
        }
    } catch (error) {
        console.warn('Switching to canvas rendering', error);
        fallback();
    }

    controls.forEach((button, i) => button.addEventListener('click', () => select(i)));
    play.addEventListener('click', () => setPlaying(!playing));
    reduced.addEventListener('change', e => {
        updateSpread();
        if (!e.matches) return;
        targetX = targetY = 0;
        setPlaying(false);
        select(active);
    });
    plot.tabIndex = 0;
    plot.setAttribute('role', 'button');
    plot.setAttribute('aria-label', 'Next biological scale. Use left and right keys to rotate.');
    plot.addEventListener('click', event => {
        // Assistive technology can activate the figure without a pointer.
        if (event.detail === 0) select((active + 1) % stages.length);
    });
    plot.title = 'Drag to rotate or click to change scale';
    plot.addEventListener('pointerdown', e => {
        if (!e.isPrimary || e.button !== 0) return;
        plot.setPointerCapture(e.pointerId);
        drag = {x:e.clientX, y:e.clientY, yaw, pitch, moved:false};
    });
    plot.addEventListener('pointerleave', () => { targetX = targetY = 0; });
    plot.addEventListener('pointermove', e => {
        if (!drag && e.pointerType === 'mouse' && playing && !reduced.matches) {
            const rect = plot.getBoundingClientRect();
            targetX = (e.clientX - rect.left - rect.width / 2) * .0009;
            targetY = (e.clientY - rect.top - rect.height / 2) * .0007;
        }
        if (!drag || !e.isPrimary) return;
        const x = e.clientX - drag.x, y = e.clientY - drag.y;
        if (Math.abs(x) + Math.abs(y) < 5 && !drag.moved) return;
        drag.moved = true;
        yaw = drag.yaw + x * .012;
        pitch = Math.max(-1.2, Math.min(1.2, drag.pitch + y * .009));
        draw();
    });
    plot.addEventListener('pointerup', e => {
        if (!drag || !e.isPrimary) return;
        if (!drag.moved) select((active + 1) % stages.length);
        else draw();
        drag = null;
        last = null;
        wake();
    });
    plot.addEventListener('lostpointercapture', () => { drag = null; last = null; wake(); });
    plot.addEventListener('keydown', e => {
        if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            select((active + 1) % stages.length);
        } else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
            e.preventDefault();
            yaw += e.key === 'ArrowLeft' ? -.21 : .21;
            draw();
        }
    });

    cycle.classList.add('interactive');
    figure.querySelector('figcaption').hidden = false;
    play.hidden = false;
    setPlaying(playing);
    resize();
    figure.classList.add('ready');
    if ('ResizeObserver' in window) new ResizeObserver(resize).observe(plot);
    else window.addEventListener('resize', resize);
    if ('IntersectionObserver' in window) {
        // On narrow screens the typewriter can be visible above the model.
        new IntersectionObserver(([entry]) => {
            visible = entry.isIntersecting;
            last = null;
            wake();
        }).observe(figure.closest('.hero-layout'));
    }
    window.addEventListener('scroll', updateSpread, {passive:true});
    document.addEventListener('visibilitychange', () => { last = null; wake(); });
    wake();
})();
