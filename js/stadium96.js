// ======================================================
// AMBIENTE ESTILO FUTEBOL BRASILEIRO 96
// ======================================================
// Estádio fechado desenhado por código (nenhum asset do jogo comercial):
// arquibancadas nos quatro lados, torcida com as cores dos times, faixas,
// placas fictícias, bancos, refletores, fotógrafos e apresentação do gol.
// A parte pesada é pré-renderizada numa textura; por quadro só entram
// torcedores animados esparsos, bandeiras, flashes e figuras do entorno.

const STADIUM_PAD_X = 430;
const STADIUM_PAD_Y = 360;
const STADIUM_MIN_X = FIELD_LEFT - STADIUM_PAD_X;
const STADIUM_MIN_Y = FIELD_TOP - STADIUM_PAD_Y;
const STADIUM_MAX_X = FIELD_RIGHT + STADIUM_PAD_X;
const STADIUM_MAX_Y = FIELD_BOTTOM + STADIUM_PAD_Y;

let pitchTexture = null;
let pitchTextureTeamKey = '';
let crowdFans = [];
let stadiumFlags = [];
let stadiumFlashes = [];
let stadiumExcitement = 0.22;
let stadiumReactionTimer = 0;
let stadiumReactionType = null;
let stadiumWaveTimer = 0;
let stadiumWaveNext = 780;
let stadiumFrame = 0;
let stadiumLastWhistle = 0;
let goalPresentation = null;

const STADIUM_ADS = [
    { text: 'RETRO COLA', bg: '#c40000', fg: '#ffffff' },
    { text: 'PIXEL SPORTS', bg: '#102a6b', fg: '#ffea00' },
    { text: 'CHUTEIRA 96', bg: '#ffea00', fg: '#111111' },
    { text: 'SUCO TROPICAL', bg: '#0b7a3e', fg: '#ffffff' },
    { text: 'BANCO DO BAIRRO', bg: '#ffffff', fg: '#123a8f' },
    { text: 'TV RETRO', bg: '#5b1b8f', fg: '#ffffff' },
    { text: 'PNEUS VELOZ', bg: '#151515', fg: '#ff8a00' },
    { text: 'CAFE DA VILA', bg: '#7a3b12', fg: '#ffe9b0' },
];

function stadiumTeamKey() {
    const a = myTeamData || {};
    const b = oppTeamData || {};
    return [a.name, a.shirt, a.trim, b.name, b.shirt, b.trim].join('|');
}

function stadiumRng(seedText) {
    let seed = 2166136261;
    const text = String(seedText || 'retro-soccer');
    for (let i = 0; i < text.length; i++) {
        seed ^= text.charCodeAt(i);
        seed = Math.imul(seed, 16777619);
    }
    return function () {
        seed += 0x6D2B79F5;
        let t = seed;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

function stadiumRect(c, x, y, w, h, color) {
    c.fillStyle = color;
    c.fillRect(x, y, w, h);
}

function stadiumRing(c, outer, inner, color) {
    c.fillStyle = color;
    c.beginPath();
    c.rect(outer.x, outer.y, outer.w, outer.h);
    c.rect(inner.x, inner.y, inner.w, inner.h);
    c.fill('evenodd');
}

function expandRect(rect, dx, dy) {
    return { x: rect.x - dx, y: rect.y - dy, w: rect.w + dx * 2, h: rect.h + dy * 2 };
}

function pointInRect(x, y, rect) {
    return x >= rect.x && x <= rect.x + rect.w && y >= rect.y && y <= rect.y + rect.h;
}

function stadiumSectorTeam(x, y, inner) {
    // Time 1 domina a arquibancada de cima e a de trás do gol esquerdo;
    // time 2, a de baixo e a do gol direito. Os cantos ficam misturados.
    const left = x < inner.x;
    const right = x > inner.x + inner.w;
    const top = y < inner.y;
    const bottom = y > inner.y + inner.h;
    if (top && !left && !right) return 1;
    if (bottom && !left && !right) return 2;
    if (left && !top && !bottom) return 1;
    if (right && !top && !bottom) return 2;
    return x < FIELD_MID_X ? 1 : 2;
}

function crowdColorFor(teamId, rng) {
    const team = teamId === 1 ? myTeamData : oppTeamData;
    const other = teamId === 1 ? oppTeamData : myTeamData;
    const r = rng();
    if (!team) return ['#eeeeee', '#3366cc', '#cc3333', '#ffd23f'][Math.floor(r * 4)];
    if (r < 0.46) return team.shirt;
    if (r < 0.58) return team.trim || '#ffffff';
    if (r < 0.66 && other) return other.shirt;
    if (r < 0.76) return '#f2f2f2';
    if (r < 0.84) return '#20242c';
    if (r < 0.92) return ['#e0a97a', '#c88958', '#8d5a3b', '#f2c9a0'][Math.floor(rng() * 4)];
    return ['#ffd23f', '#33aaff', '#ff5533', '#33cc77'][Math.floor(rng() * 4)];
}

function drawStadiumBanner(c, x, y, w, h, text, bg, fg, rotate) {
    c.save();
    c.translate(x + w / 2, y + h / 2);
    if (rotate) c.rotate(rotate);
    const bw = rotate ? h : w;
    const bh = rotate ? w : h;
    c.fillStyle = 'rgba(0,0,0,0.35)';
    c.fillRect(-bw / 2 + 4, -bh / 2 + 5, bw, bh);
    c.fillStyle = bg;
    c.fillRect(-bw / 2, -bh / 2, bw, bh);
    c.strokeStyle = fg;
    c.lineWidth = 4;
    c.strokeRect(-bw / 2 + 3, -bh / 2 + 3, bw - 6, bh - 6);
    c.fillStyle = fg;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    let size = Math.min(42, bh * 0.52);
    c.font = `900 ${size}px Arial, sans-serif`;
    while (c.measureText(text).width > bw - 28 && size > 15) {
        size -= 2;
        c.font = `900 ${size}px Arial, sans-serif`;
    }
    c.fillText(text, 0, 2);
    c.restore();
}

function drawAdBoard(c, x, y, w, h, ad, rotate) {
    c.save();
    c.translate(x + w / 2, y + h / 2);
    if (rotate) c.rotate(rotate);
    const bw = rotate ? h : w;
    const bh = rotate ? w : h;
    c.fillStyle = ad.bg;
    c.fillRect(-bw / 2, -bh / 2, bw, bh);
    c.strokeStyle = 'rgba(0,0,0,0.55)';
    c.lineWidth = 2;
    c.strokeRect(-bw / 2 + 1, -bh / 2 + 1, bw - 2, bh - 2);
    c.fillStyle = ad.fg;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    let size = 24;
    c.font = `900 ${size}px Arial, sans-serif`;
    while (c.measureText(ad.text).width > bw - 24 && size > 13) {
        size -= 1;
        c.font = `900 ${size}px Arial, sans-serif`;
    }
    c.fillText(ad.text, 0, 1);
    c.restore();
}

// Textura completa do estádio + gramado. Reconstruída quando os times mudam
// (as cores/nomes da torcida e das faixas acompanham o confronto).
function buildPitchTexture(force) {
    const key = stadiumTeamKey();
    if (pitchTexture && !force && key === pitchTextureTeamKey) return pitchTexture;
    pitchTextureTeamKey = key;

    const rng = stadiumRng(key);
    const off = document.createElement('canvas');
    off.width = STADIUM_MAX_X - STADIUM_MIN_X;
    off.height = STADIUM_MAX_Y - STADIUM_MIN_Y;
    const c = off.getContext('2d');
    c.translate(-STADIUM_MIN_X, -STADIUM_MIN_Y);

    const field = { x: FIELD_LEFT, y: FIELD_TOP, w: FIELD_W, h: FIELD_H };
    const apron = expandRect(field, 30, 30);
    const boards = expandRect(field, 64, 64);
    const walkway = expandRect(field, 78, 78);
    const standsOuter = expandRect(field, 400, 330);

    // Entorno noturno fora do estádio.
    const outerGrad = c.createLinearGradient(0, STADIUM_MIN_Y, 0, STADIUM_MAX_Y);
    outerGrad.addColorStop(0, '#07130d');
    outerGrad.addColorStop(0.5, '#10251a');
    outerGrad.addColorStop(1, '#050d09');
    stadiumRect(c, STADIUM_MIN_X, STADIUM_MIN_Y, off.width, off.height, outerGrad);
    for (let i = 0; i < 2600; i++) {
        const x = STADIUM_MIN_X + rng() * off.width;
        const y = STADIUM_MIN_Y + rng() * off.height;
        if (pointInRect(x, y, standsOuter)) continue;
        c.fillStyle = rng() < 0.5 ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.18)';
        c.fillRect(x, y, 3, 3);
    }

    // Arquibancadas em degraus: anéis concêntricos com sombreamento.
    stadiumRect(c, standsOuter.x - 18, standsOuter.y - 18, standsOuter.w + 36, standsOuter.h + 36, '#0a0f16');
    stadiumRect(c, standsOuter.x - 10, standsOuter.y - 10, standsOuter.w + 20, standsOuter.h + 20, '#26313d');
    const tiers = 13;
    for (let i = tiers - 1; i >= 0; i--) {
        const t0 = i / tiers;
        const t1 = (i + 1) / tiers;
        const outer = {
            x: lerp(walkway.x, standsOuter.x, t1),
            y: lerp(walkway.y, standsOuter.y, t1),
            w: lerp(walkway.w, standsOuter.w, t1),
            h: lerp(walkway.h, standsOuter.h, t1),
        };
        const inner = {
            x: lerp(walkway.x, standsOuter.x, t0),
            y: lerp(walkway.y, standsOuter.y, t0),
            w: lerp(walkway.w, standsOuter.w, t0),
            h: lerp(walkway.h, standsOuter.h, t0),
        };
        stadiumRing(c, outer, inner, i % 2 ? '#1b2733' : '#222f3d');
        c.strokeStyle = 'rgba(255,255,255,0.07)';
        c.lineWidth = 2;
        c.strokeRect(inner.x, inner.y, inner.w, inner.h);
    }

    // Torcida estática pixelada (a camada animada entra por cima).
    for (let y = standsOuter.y + 8; y < standsOuter.y + standsOuter.h - 6; y += 9) {
        for (let x = standsOuter.x + 8; x < standsOuter.x + standsOuter.w - 6; x += 9) {
            if (pointInRect(x, y, walkway)) continue;
            const jx = x + (rng() - 0.5) * 4;
            const jy = y + (rng() - 0.5) * 4;
            const teamId = stadiumSectorTeam(jx, jy, walkway);
            c.fillStyle = crowdColorFor(teamId, rng);
            c.globalAlpha = 0.72 + rng() * 0.28;
            c.fillRect(jx, jy, 4.5, 5.5);
            if (rng() < 0.32) {
                c.fillStyle = ['#e0a97a', '#c88958', '#8d5a3b', '#f2c9a0'][Math.floor(rng() * 4)];
                c.fillRect(jx + 0.8, jy - 2.6, 3, 3);
            }
        }
    }
    c.globalAlpha = 1;

    // Divisões de setores, escadas e túneis.
    c.strokeStyle = 'rgba(5,10,16,0.72)';
    c.lineWidth = 7;
    [0.18, 0.36, 0.5, 0.64, 0.82].forEach(f => {
        const x = standsOuter.x + standsOuter.w * f;
        c.beginPath(); c.moveTo(x, standsOuter.y); c.lineTo(x, walkway.y); c.stroke();
        c.beginPath(); c.moveTo(x, walkway.y + walkway.h); c.lineTo(x, standsOuter.y + standsOuter.h); c.stroke();
    });
    [0.2, 0.38, 0.5, 0.62, 0.8].forEach(f => {
        const y = standsOuter.y + standsOuter.h * f;
        c.beginPath(); c.moveTo(standsOuter.x, y); c.lineTo(walkway.x, y); c.stroke();
        c.beginPath(); c.moveTo(walkway.x + walkway.w, y); c.lineTo(standsOuter.x + standsOuter.w, y); c.stroke();
    });
    c.fillStyle = 'rgba(210,220,228,0.20)';
    [0.27, 0.57, 0.73].forEach(f => {
        const x = standsOuter.x + standsOuter.w * f;
        c.fillRect(x - 9, standsOuter.y + 12, 18, walkway.y - standsOuter.y - 24);
        c.fillRect(x - 9, walkway.y + walkway.h + 12, 18, standsOuter.y + standsOuter.h - walkway.y - walkway.h - 24);
    });
    const tunnel = (x, y, w, h) => {
        c.fillStyle = '#05080d';
        c.beginPath();
        c.moveTo(x, y + h);
        c.lineTo(x, y + h * 0.35);
        c.quadraticCurveTo(x + w / 2, y - h * 0.25, x + w, y + h * 0.35);
        c.lineTo(x + w, y + h);
        c.closePath();
        c.fill();
        c.strokeStyle = 'rgba(255,255,255,0.28)';
        c.lineWidth = 3;
        c.stroke();
    };
    tunnel(FIELD_MID_X - 70, standsOuter.y + 58, 140, 92);
    tunnel(FIELD_MID_X - 70, standsOuter.y + standsOuter.h - 150, 140, 92);
    tunnel(standsOuter.x + 62, FIELD_MID_Y - 58, 104, 116);
    tunnel(standsOuter.x + standsOuter.w - 166, FIELD_MID_Y - 58, 104, 116);

    // Faixas grandes com os nomes dos times.
    const team1 = myTeamData || { name: 'RETRO SOCCER', shirt: '#123a8f', trim: '#ffffff' };
    const team2 = oppTeamData || { name: 'WORLD EDITION', shirt: '#c40000', trim: '#ffffff' };
    drawStadiumBanner(c, FIELD_MID_X - 520, standsOuter.y + 82, 1040, 76,
        team1.name, team1.shirt, isLightColor(team1.shirt) ? '#111111' : '#ffffff');
    drawStadiumBanner(c, FIELD_MID_X - 520, standsOuter.y + standsOuter.h - 158, 1040, 76,
        team2.name, team2.shirt, isLightColor(team2.shirt) ? '#111111' : '#ffffff');
    drawStadiumBanner(c, standsOuter.x + 86, FIELD_MID_Y - 250, 54, 500,
        'VAMOS!', team1.trim || '#ffea00', isLightColor(team1.trim || '#ffea00') ? '#111111' : '#ffffff', -Math.PI / 2);
    drawStadiumBanner(c, standsOuter.x + standsOuter.w - 140, FIELD_MID_Y - 250, 54, 500,
        'RETRO 96', team2.trim || '#ffffff', isLightColor(team2.trim || '#ffffff') ? '#111111' : '#ffffff', Math.PI / 2);

    // Circulação, alambrado e placas fictícias nos quatro lados.
    stadiumRing(c, walkway, boards, '#39434d');
    c.strokeStyle = 'rgba(255,255,255,0.22)';
    c.lineWidth = 2;
    c.strokeRect(walkway.x + 3, walkway.y + 3, walkway.w - 6, walkway.h - 6);

    const boardH = boards.y + boards.h - apron.y - apron.h; // 34
    const topSegments = 7;
    for (let i = 0; i < topSegments; i++) {
        const w = boards.w / topSegments;
        const x = boards.x + i * w;
        drawAdBoard(c, x, boards.y, w, boardH, STADIUM_ADS[i % STADIUM_ADS.length]);
        drawAdBoard(c, x, apron.y + apron.h, w, boardH, STADIUM_ADS[(i + 3) % STADIUM_ADS.length]);
    }
    const sideSegments = 5;
    for (let i = 0; i < sideSegments; i++) {
        const h = apron.h / sideSegments;
        const y = apron.y + i * h;
        drawAdBoard(c, boards.x, y, boardH, h, STADIUM_ADS[(i + 1) % STADIUM_ADS.length], -Math.PI / 2);
        drawAdBoard(c, apron.x + apron.w, y, boardH, h, STADIUM_ADS[(i + 5) % STADIUM_ADS.length], Math.PI / 2);
    }

    // Faixa de terra/concreto entre placas e gramado.
    stadiumRing(c, apron, field, '#8a6b45');
    stadiumRing(c, expandRect(field, 22, 22), field, '#6f5638');
    for (let i = 0; i < 5200; i++) {
        const x = apron.x + rng() * apron.w;
        const y = apron.y + rng() * apron.h;
        if (pointInRect(x, y, field)) continue;
        c.fillStyle = rng() < 0.5 ? 'rgba(255,235,190,0.16)' : 'rgba(35,22,10,0.20)';
        c.fillRect(x, y, 3, 2);
    }
    // Portão do túnel na placa de baixo (por onde os times entram).
    c.fillStyle = '#05080d';
    c.fillRect(FIELD_MID_X - 95, apron.y + apron.h, 190, boardH);
    c.strokeStyle = 'rgba(255,255,255,0.55)';
    c.lineWidth = 3;
    c.strokeRect(FIELD_MID_X - 95, apron.y + apron.h, 190, boardH);
    c.fillStyle = team1.shirt;
    c.fillRect(FIELD_MID_X - 95, apron.y + apron.h, 12, boardH);
    c.fillStyle = team2.shirt;
    c.fillRect(FIELD_MID_X + 83, apron.y + apron.h, 12, boardH);

    // Tapetes dos fotógrafos ao lado da caixa do gol (fora da rede) e
    // marcação da área técnica.
    c.fillStyle = 'rgba(10,14,20,0.55)';
    [-330, 150].forEach(dy => {
        c.fillRect(FIELD_LEFT - 62, FIELD_MID_Y + dy, 36, 180);
        c.fillRect(FIELD_RIGHT + 26, FIELD_MID_Y + dy, 36, 180);
    });
    c.strokeStyle = 'rgba(255,255,255,0.65)';
    c.lineWidth = 3;
    c.strokeRect(FIELD_MID_X - 330, FIELD_BOTTOM + 34, 660, 28);

    // Gramado saturado, faixas de corte e grão.
    c.save();
    c.beginPath();
    c.rect(field.x, field.y, field.w, field.h);
    c.clip();
    stadiumRect(c, field.x, field.y, field.w, field.h, '#1d8f43');
    const stripeW = 210;
    for (let x = field.x, i = 0; x < field.x + field.w; x += stripeW, i++) {
        if (i % 2) stadiumRect(c, x, field.y, stripeW, field.h, '#24a64b');
    }
    c.globalAlpha = 0.10;
    for (let i = -field.h; i < field.w; i += 92) {
        c.fillStyle = i % 184 === 0 ? '#ffffff' : '#064d24';
        c.beginPath();
        c.moveTo(field.x + i, field.y);
        c.lineTo(field.x + i + 46, field.y);
        c.lineTo(field.x + i + 46 - field.h * 0.28, field.y + field.h);
        c.lineTo(field.x + i - field.h * 0.28, field.y + field.h);
        c.closePath();
        c.fill();
    }
    c.globalAlpha = 1;
    for (let i = 0; i < 15000; i++) {
        const x = field.x + rng() * field.w;
        const y = field.y + rng() * field.h;
        c.fillStyle = rng() < 0.52 ? 'rgba(190,255,190,0.13)' : 'rgba(0,70,28,0.16)';
        c.fillRect(x, y, 3, 2);
    }
    // Desgaste leve no centro e nas áreas.
    [[FIELD_MID_X, FIELD_MID_Y, 300], [FIELD_LEFT + 265, FIELD_MID_Y, 285], [FIELD_RIGHT - 265, FIELD_MID_Y, 285]].forEach(([x, y, r]) => {
        const g = c.createRadialGradient(x, y, 10, x, y, r);
        g.addColorStop(0, 'rgba(214,190,120,0.13)');
        g.addColorStop(1, 'rgba(214,190,120,0)');
        c.fillStyle = g;
        c.beginPath(); c.ellipse(x, y, r, r * 0.58, 0, 0, Math.PI * 2); c.fill();
    });
    const light = c.createRadialGradient(FIELD_MID_X, FIELD_MID_Y, 80, FIELD_MID_X, FIELD_MID_Y, FIELD_W * 0.68);
    light.addColorStop(0, 'rgba(255,255,230,0.07)');
    light.addColorStop(1, 'rgba(0,0,0,0.13)');
    stadiumRect(c, field.x, field.y, field.w, field.h, light);
    c.restore();

    // Linhas grossas com sombra, como pintura de estádio antigo.
    const drawLines = (offset, color, width) => {
        c.save();
        c.translate(offset, offset);
        c.strokeStyle = color;
        c.fillStyle = color;
        c.lineWidth = width;
        c.strokeRect(field.x, field.y, field.w, field.h);
        c.beginPath(); c.moveTo(FIELD_MID_X, field.y); c.lineTo(FIELD_MID_X, field.y + field.h); c.stroke();
        c.beginPath(); c.arc(FIELD_MID_X, FIELD_MID_Y, CENTER_CIRCLE_RADIUS, 0, Math.PI * 2); c.stroke();
        c.beginPath(); c.arc(FIELD_MID_X, FIELD_MID_Y, 5, 0, Math.PI * 2); c.fill();
        [FIELD_LEFT, FIELD_RIGHT].forEach((gx, side) => {
            const dir = side === 0 ? 1 : -1;
            c.strokeRect(gx, FIELD_MID_Y - PENALTY_BOX_HALF_H, PENALTY_BOX_DEPTH * dir, PENALTY_BOX_HALF_H * 2);
            c.strokeRect(gx, FIELD_MID_Y - GOAL_BOX_HALF_H, GOAL_BOX_DEPTH * dir, GOAL_BOX_HALF_H * 2);
            c.beginPath(); c.arc(gx + PENALTY_SPOT_DIST * dir, FIELD_MID_Y, 5, 0, Math.PI * 2); c.fill();
            const arcOffset = PENALTY_BOX_DEPTH - PENALTY_SPOT_DIST;
            const arcAngle = Math.acos(arcOffset / CENTER_CIRCLE_RADIUS);
            c.beginPath();
            c.arc(gx + PENALTY_SPOT_DIST * dir, FIELD_MID_Y, CENTER_CIRCLE_RADIUS,
                side === 0 ? -arcAngle : Math.PI - arcAngle,
                side === 0 ? arcAngle : Math.PI + arcAngle);
            c.stroke();
            c.beginPath(); c.arc(gx, FIELD_TOP, CORNER_ARC_RADIUS, 0, Math.PI / 2); c.stroke();
            c.beginPath(); c.arc(gx, FIELD_BOTTOM, CORNER_ARC_RADIUS, -Math.PI / 2, 0); c.stroke();
        });
        c.restore();
    };
    drawLines(3, 'rgba(0,45,20,0.35)', 5);
    drawLines(0, 'rgba(255,255,255,0.94)', 4);

    // Brilho dos refletores sobre arquibancada e gramado.
    [[standsOuter.x + 70, standsOuter.y + 55], [standsOuter.x + standsOuter.w - 70, standsOuter.y + 55],
     [standsOuter.x + 70, standsOuter.y + standsOuter.h - 55], [standsOuter.x + standsOuter.w - 70, standsOuter.y + standsOuter.h - 55]
    ].forEach(([x, y]) => {
        const g = c.createRadialGradient(x, y, 0, x, y, 620);
        g.addColorStop(0, 'rgba(255,255,220,0.20)');
        g.addColorStop(1, 'rgba(255,255,220,0)');
        c.fillStyle = g;
        c.fillRect(x - 620, y - 620, 1240, 1240);
    });

    pitchTexture = off;
    return pitchTexture;
}

function ensureStadiumTexture() {
    buildPitchTexture(false);
    if (crowdFans.length === 0) generateCrowd();
}

// Torcedores animados esparsos sobre a textura estática.
function generateCrowd() {
    const rng = stadiumRng(stadiumTeamKey() + '|animated');
    const field = { x: FIELD_LEFT, y: FIELD_TOP, w: FIELD_W, h: FIELD_H };
    const walkway = expandRect(field, 78, 78);
    const standsOuter = expandRect(field, 400, 330);
    crowdFans = [];
    let guard = 0;
    while (crowdFans.length < 850 && guard++ < 12000) {
        const x = standsOuter.x + 18 + rng() * (standsOuter.w - 36);
        const y = standsOuter.y + 18 + rng() * (standsOuter.h - 36);
        if (pointInRect(x, y, walkway)) continue;
        const teamId = stadiumSectorTeam(x, y, walkway);
        // Coordenada aproximada ao redor do estádio para a onda mexicana.
        const dx = (x - FIELD_MID_X) / (standsOuter.w / 2);
        const dy = (y - FIELD_MID_Y) / (standsOuter.h / 2);
        let perim = Math.atan2(dy, dx) / (Math.PI * 2);
        if (perim < 0) perim += 1;
        crowdFans.push({
            x, y, teamId, perim,
            color: crowdColorFor(teamId, rng),
            phase: rng() * Math.PI * 2,
            speed: 0.75 + rng() * 0.8,
        });
    }

    stadiumFlags = [];
    const flagSpots = [];
    for (let i = 0; i < 8; i++) {
        flagSpots.push({ x: FIELD_LEFT + 300 + i * 390, y: FIELD_TOP - 190, teamId: 1 });
        flagSpots.push({ x: FIELD_LEFT + 300 + i * 390, y: FIELD_BOTTOM + 190, teamId: 2 });
    }
    for (let i = 0; i < 5; i++) {
        flagSpots.push({ x: FIELD_LEFT - 215, y: FIELD_TOP + 320 + i * 360, teamId: 1 });
        flagSpots.push({ x: FIELD_RIGHT + 215, y: FIELD_TOP + 320 + i * 360, teamId: 2 });
    }
    flagSpots.forEach((spot, i) => {
        const team = spot.teamId === 1 ? myTeamData : oppTeamData;
        stadiumFlags.push({
            ...spot,
            phase: i * 0.73,
            color: team ? team.shirt : '#ffffff',
            color2: team ? (team.trim || '#ffffff') : '#ffea00',
        });
    });
}

// Desenha a camada viva da torcida. Deve ser chamada com a transformação
// do gramado ativa (mesma projeção diagonal do campo).
function drawCrowd(time) {
    if (crowdFans.length === 0) generateCrowd();
    const excitement = stadiumExcitement;
    const waveActive = stadiumWaveTimer > 0;
    const waveCenter = waveActive ? (1 - stadiumWaveTimer / 420) : -10;

    ctx.save();
    crowdFans.forEach(f => {
        const sp = worldToScreen(f.x, f.y);
        if (sp.x < -24 || sp.x > canvas.width + 24 || sp.y < -24 || sp.y > canvas.height + 24) return;
        let waveBoost = 0;
        if (waveActive) {
            let d = Math.abs(f.perim - waveCenter);
            d = Math.min(d, 1 - d);
            if (d < 0.075) waveBoost = 1 - d / 0.075;
        }
        const bounce = Math.abs(Math.sin(time * (2.2 + excitement * 5.5) * f.speed + f.phase)) *
            (0.7 + excitement * 3.6 + waveBoost * 8);
        ctx.globalAlpha = 0.78 + waveBoost * 0.22;
        ctx.fillStyle = waveBoost > 0.55 ? '#ffffff' : f.color;
        ctx.fillRect(f.x - 2.2, f.y - bounce, 4.4, 6.2);
        if (excitement > 0.55 || waveBoost > 0.25) {
            ctx.fillRect(f.x - 4.2, f.y - bounce - 4.5, 2, 5);
            ctx.fillRect(f.x + 2.2, f.y - bounce - 4.5, 2, 5);
        }
    });
    ctx.globalAlpha = 1;

    // Bandeiras tremulando nas arquibancadas.
    stadiumFlags.forEach(flag => {
        const sp = worldToScreen(flag.x, flag.y);
        if (sp.x < -90 || sp.x > canvas.width + 90 || sp.y < -90 || sp.y > canvas.height + 90) return;
        const wave = Math.sin(time * (3.2 + excitement * 2.4) + flag.phase) * 7;
        ctx.strokeStyle = 'rgba(240,240,240,0.85)';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(flag.x, flag.y + 34);
        ctx.lineTo(flag.x, flag.y - 42);
        ctx.stroke();
        ctx.fillStyle = flag.color;
        ctx.beginPath();
        ctx.moveTo(flag.x, flag.y - 42);
        ctx.quadraticCurveTo(flag.x + 26, flag.y - 48 + wave, flag.x + 52, flag.y - 40 + wave * 1.4);
        ctx.lineTo(flag.x + 52, flag.y - 14 + wave);
        ctx.quadraticCurveTo(flag.x + 26, flag.y - 20 - wave, flag.x, flag.y - 14);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = flag.color2;
        ctx.fillRect(flag.x + 4, flag.y - 31 + wave * 0.35, 44, 6);
    });

    // Flashes de fotógrafos/torcida.
    stadiumFlashes.forEach(flash => {
        const alpha = clamp(flash.life / 7, 0, 1);
        ctx.globalAlpha = alpha;
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(flash.x, flash.y, 7 + (1 - alpha) * 8, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,210,0.9)';
        ctx.lineWidth = 2;
        for (let i = 0; i < 4; i++) {
            const a = i * Math.PI / 2 + 0.4;
            ctx.beginPath();
            ctx.moveTo(flash.x + Math.cos(a) * 5, flash.y + Math.sin(a) * 5);
            ctx.lineTo(flash.x + Math.cos(a) * 18, flash.y + Math.sin(a) * 18);
            ctx.stroke();
        }
    });
    ctx.globalAlpha = 1;
    ctx.restore();
}

// Pipeline do chão do estádio usado pela partida e pelo trailer.
function drawStadiumGround(time) {
    ensureStadiumTexture();
    drawSurround();
    applyGroundTransform();
    // Recorta a textura pré-renderizada na região visível: o estádio
    // inteiro existe, mas só a parte na tela é rasterizada por quadro.
    const det = CAM_AX * CAM_BY - CAM_AY * CAM_BX;
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    [[-90, -90], [canvas.width + 90, -90], [-90, canvas.height + 90],
     [canvas.width + 90, canvas.height + 90]].forEach(([sx, sy]) => {
        const px = (sx - canvas.width / 2 - viewShakeX) / viewZoom;
        const py = (sy - canvas.height / 2 - viewShakeY) / viewZoom;
        const wx = camera.x + (px * CAM_BY - py * CAM_BX) / det;
        const wy = camera.y + (CAM_AX * py - CAM_AY * px) / det;
        minX = Math.min(minX, wx); maxX = Math.max(maxX, wx);
        minY = Math.min(minY, wy); maxY = Math.max(maxY, wy);
    });
    const srcX = clamp(Math.floor(minX - STADIUM_MIN_X), 0, pitchTexture.width - 1);
    const srcY = clamp(Math.floor(minY - STADIUM_MIN_Y), 0, pitchTexture.height - 1);
    const srcW = clamp(Math.ceil(maxX - STADIUM_MIN_X) - srcX, 1, pitchTexture.width - srcX);
    const srcH = clamp(Math.ceil(maxY - STADIUM_MIN_Y) - srcY, 1, pitchTexture.height - srcY);
    ctx.drawImage(pitchTexture, srcX, srcY, srcW, srcH,
        STADIUM_MIN_X + srcX, STADIUM_MIN_Y + srcY, srcW, srcH);
    drawCrowd(time);
    resetTransform();
}

function drawCornerFlag(x, y, color, time) {
    const p = worldToScreen(x, y);
    if (p.x < -40 || p.x > canvas.width + 40 || p.y < -70 || p.y > canvas.height + 40) return;
    const wave = Math.sin(time * 6 + x * 0.01 + y * 0.01) * 3;
    ctx.save();
    ctx.strokeStyle = '#f4f4f4';
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x, p.y - 42); ctx.stroke();
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(p.x, p.y - 42);
    ctx.quadraticCurveTo(p.x + 15, p.y - 45 + wave, p.x + 29, p.y - 38 + wave);
    ctx.lineTo(p.x, p.y - 29);
    ctx.closePath(); ctx.fill();
    ctx.restore();
}

function drawFloodlight(x, y) {
    const p = worldToScreen(x, y);
    if (p.x < -130 || p.x > canvas.width + 130 || p.y < -190 || p.y > canvas.height + 80) return;
    ctx.save();
    const glow = ctx.createRadialGradient(p.x, p.y - 128, 4, p.x, p.y - 128, 105);
    glow.addColorStop(0, 'rgba(255,255,220,0.34)');
    glow.addColorStop(1, 'rgba(255,255,220,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(p.x - 110, p.y - 238, 220, 220);
    ctx.strokeStyle = '#1b242e';
    ctx.lineWidth = 7;
    ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x, p.y - 112); ctx.stroke();
    ctx.strokeStyle = '#394653';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(p.x - 17, p.y); ctx.lineTo(p.x, p.y - 72); ctx.lineTo(p.x + 17, p.y);
    ctx.stroke();
    ctx.fillStyle = '#111820';
    ctx.fillRect(p.x - 42, p.y - 148, 84, 42);
    ctx.strokeStyle = '#6b7a88';
    ctx.lineWidth = 2;
    ctx.strokeRect(p.x - 42, p.y - 148, 84, 42);
    for (let row = 0; row < 3; row++) {
        for (let col = 0; col < 5; col++) {
            ctx.fillStyle = '#fffbd0';
            ctx.beginPath();
            ctx.arc(p.x - 30 + col * 15, p.y - 138 + row * 13, 4.6, 0, Math.PI * 2);
            ctx.fill();
        }
    }
    ctx.restore();
}

function drawBench(team, centerX, time, coachPhase) {
    const base = worldToScreen(centerX, FIELD_BOTTOM + 48);
    if (base.x < 110 || base.x > canvas.width - 110 || base.y < 80 || base.y > canvas.height - 40) return;
    const w = 190;
    ctx.save();
    ctx.translate(base.x, base.y);
    ctx.scale(0.78, 0.78);
    ctx.translate(-base.x, -base.y);
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.fillRect(base.x - w / 2 + 5, base.y - 8, w, 14);
    ctx.fillStyle = '#17212c';
    ctx.fillRect(base.x - w / 2, base.y - 54, w, 48);
    ctx.fillStyle = team ? team.shirt : '#334155';
    ctx.fillRect(base.x - w / 2 - 6, base.y - 64, w + 12, 13);
    ctx.fillStyle = 'rgba(255,255,255,0.16)';
    ctx.fillRect(base.x - w / 2 + 8, base.y - 48, w - 16, 35);
    // Reservas sentados.
    for (let i = 0; i < 6; i++) {
        const x = base.x - 72 + i * 27;
        const bob = Math.sin(time * 3 + i * 1.7 + coachPhase) * (1 + stadiumExcitement * 2);
        ctx.fillStyle = ['#e0a97a', '#c88958', '#8d5a3b', '#f2c9a0'][i % 4];
        ctx.beginPath(); ctx.arc(x, base.y - 39 + bob, 6, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = team ? team.shirt : '#64748b';
        ctx.fillRect(x - 8, base.y - 33 + bob, 16, 19);
        ctx.fillStyle = '#111827';
        ctx.fillRect(x - 8, base.y - 15, 7, 10);
        ctx.fillRect(x + 1, base.y - 15, 7, 10);
    }
    // Técnico andando e gesticulando na área técnica.
    const coachX = base.x + Math.sin(time * 0.9 + coachPhase) * 58;
    const gesture = stadiumExcitement > 0.58 || stadiumReactionTimer > 0;
    ctx.fillStyle = '#c88958';
    ctx.beginPath(); ctx.arc(coachX, base.y - 48, 7, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#111827';
    ctx.fillRect(coachX - 8, base.y - 41, 16, 25);
    ctx.strokeStyle = '#111827';
    ctx.lineWidth = 5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(coachX - 7, base.y - 36);
    ctx.lineTo(coachX - 18, gesture ? base.y - 55 : base.y - 24);
    ctx.moveTo(coachX + 7, base.y - 36);
    ctx.lineTo(coachX + 18, gesture ? base.y - 58 : base.y - 25);
    ctx.moveTo(coachX - 4, base.y - 16);
    ctx.lineTo(coachX - 9, base.y + 2);
    ctx.moveTo(coachX + 4, base.y - 16);
    ctx.lineTo(coachX + 10, base.y + 2);
    ctx.stroke();
    ctx.restore();
}

function drawPhotographers(time) {
    // Ao lado da caixa do gol, fora da rede e antes das placas: sentados
    // no banquinho, colete, boné e teleobjetiva apontada para o campo.
    const spots = [];
    [-285, -175, 175, 285].forEach(dy => {
        spots.push({ x: FIELD_LEFT - 44, y: FIELD_MID_Y + dy, dir: 1 });
        spots.push({ x: FIELD_RIGHT + 44, y: FIELD_MID_Y + dy, dir: -1 });
    });
    spots.forEach((spot, i) => {
        const p = worldToScreen(spot.x, spot.y);
        if (p.x < -60 || p.x > canvas.width + 60 || p.y < -70 || p.y > canvas.height + 60) return;
        const d = spot.dir;
        const bob = Math.sin(time * 2.4 + i * 1.9) * 0.8;
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.scale(1.12, 1.12);
        ctx.translate(-p.x, -p.y);
        ctx.lineCap = 'round';
        // sombra + banquinho
        ctx.fillStyle = 'rgba(0,0,0,0.38)';
        ctx.beginPath(); ctx.ellipse(p.x, p.y + 8, 15, 4, 0, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#0b1220';
        ctx.fillRect(p.x - 9, p.y + 1, 18, 5);
        ctx.fillRect(p.x - 7, p.y + 6, 3, 5);
        ctx.fillRect(p.x + 4, p.y + 6, 3, 5);
        // pernas dobradas (sentado)
        ctx.strokeStyle = '#1f2937';
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.moveTo(p.x - 3, p.y - 2);
        ctx.lineTo(p.x + d * 9, p.y - 1);
        ctx.lineTo(p.x + d * 10, p.y + 7);
        ctx.moveTo(p.x + 4, p.y - 2);
        ctx.lineTo(p.x + d * 13, p.y + 1);
        ctx.lineTo(p.x + d * 14, p.y + 8);
        ctx.stroke();
        // tronco com colete de imprensa
        ctx.fillStyle = ['#f97316', '#eab308', '#22c55e', '#38bdf8'][i % 4];
        ctx.fillRect(p.x - 8, p.y - 22 + bob, 16, 21);
        ctx.fillStyle = 'rgba(255,255,255,0.85)';
        ctx.fillRect(p.x - 8, p.y - 14 + bob, 16, 3);
        ctx.fillStyle = 'rgba(0,0,0,0.28)';
        ctx.fillRect(p.x + (d > 0 ? 3 : -8), p.y - 22 + bob, 5, 21);
        // cabeça + boné
        ctx.fillStyle = ['#e0a97a', '#c88958', '#8d5a3b'][i % 3];
        ctx.beginPath(); ctx.arc(p.x + d * 2, p.y - 28 + bob, 6, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#111827';
        ctx.beginPath(); ctx.arc(p.x + d * 2, p.y - 30 + bob, 6.2, Math.PI, Math.PI * 2); ctx.fill();
        ctx.fillRect(p.x + d * 2 + (d > 0 ? 1 : -11), p.y - 31 + bob, 10, 3);
        // braços segurando a câmera + teleobjetiva comprida
        ctx.strokeStyle = ['#e0a97a', '#c88958', '#8d5a3b'][i % 3];
        ctx.lineWidth = 4.5;
        ctx.beginPath();
        ctx.moveTo(p.x + d * 5, p.y - 18 + bob);
        ctx.lineTo(p.x + d * 13, p.y - 24 + bob);
        ctx.moveTo(p.x - d * 5, p.y - 17 + bob);
        ctx.lineTo(p.x + d * 17, p.y - 21 + bob);
        ctx.stroke();
        ctx.fillStyle = '#05070a';
        ctx.fillRect(p.x + d * 8 - 6, p.y - 31 + bob, 13, 10);          // corpo
        ctx.fillRect(p.x + d * 20 - 3, p.y - 29 + bob, 17, 6);          // lente
        ctx.fillStyle = '#9fd8ff';
        ctx.fillRect(p.x + d * 36 - 2, p.y - 28 + bob, 3, 4);           // vidro
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(p.x + d * 11 - 2, p.y - 34 + bob, 5, 3);           // flash
        // monopé da lente até o chão
        ctx.strokeStyle = '#111827';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(p.x + d * 24, p.y - 23 + bob);
        ctx.lineTo(p.x + d * 27, p.y + 8);
        ctx.stroke();
        ctx.restore();
    });
}

function drawWarmingReserves(time) {
    if (!myTeamData || !oppTeamData || typeof drawPlayer96Cached !== 'function') return;
    const runners = [
        { team: myTeamData, teamId: 1, baseX: FIELD_MID_X - 520, phase: 0 },
        { team: myTeamData, teamId: 1, baseX: FIELD_MID_X - 430, phase: 2.2 },
        { team: oppTeamData, teamId: 2, baseX: FIELD_MID_X + 430, phase: 1.1 },
        { team: oppTeamData, teamId: 2, baseX: FIELD_MID_X + 520, phase: 3.4 },
    ];
    runners.forEach((runner, i) => {
        const x = runner.baseX + Math.sin(time * 0.55 + runner.phase) * 72;
        const p = worldToScreen(x, FIELD_BOTTOM + 45);
        if (p.x < -60 || p.x > canvas.width + 60 || p.y < -70 || p.y > canvas.height + 70) return;
        const kit = {
            shirt: runner.team.shirt, shirt2: runner.team.shirt2 || runner.team.trim,
            pattern: runner.team.pattern || 'solid', shorts: runner.team.shorts,
            sock: runner.team.sock, trim: runner.team.trim,
        };
        const skin = ['#e0a97a', '#8d5a3b', '#c88958', '#6e4028'][i];
        const runDir = Math.cos(time * 0.55 + runner.phase) < 0 ? -1 : 1;
        const drew = typeof drawPlayerSpriteV2 === 'function' &&
            drawPlayerSpriteV2(ctx, p.x, p.y + 16, 53, {
                dir: runDir < 0 ? 6 : 2, pose: 'run', flip: runDir < 0,
                phase: time * 5.2 + runner.phase, number: 12 + i,
                skin, hair: '#1c1410', kit,
            });
        if (!drew) drawPlayer96Cached(ctx, p.x, p.y + 16, 51, {
            view: 'side', pose: 'run', flip: runDir < 0,
            phase: time * 9 + runner.phase, number: 12 + i,
            skin, hair: '#1c1410', longSleeve: false, gloves: false, kit,
        });
    });
}

// Elementos verticais do entorno, desenhados em coordenadas de tela depois
// dos jogadores para não deformarem com a projeção do gramado.
function drawStadiumOverlay(time) {
    drawFloodlight(FIELD_LEFT - 305, FIELD_TOP - 215);
    drawFloodlight(FIELD_RIGHT + 305, FIELD_TOP - 215);
    drawFloodlight(FIELD_LEFT - 305, FIELD_BOTTOM + 215);
    drawFloodlight(FIELD_RIGHT + 305, FIELD_BOTTOM + 215);
    drawPhotographers(time);
    drawBench(myTeamData, FIELD_MID_X - 255, time, 0);
    drawBench(oppTeamData, FIELD_MID_X + 255, time, 2.4);
    drawWarmingReserves(time);
    drawCornerFlag(FIELD_LEFT, FIELD_TOP, '#ffea00', time);
    drawCornerFlag(FIELD_RIGHT, FIELD_TOP, '#ffea00', time);
    drawCornerFlag(FIELD_LEFT, FIELD_BOTTOM, '#ff3333', time);
    drawCornerFlag(FIELD_RIGHT, FIELD_BOTTOM, '#ff3333', time);
}

function stadiumReaction(type, teamId) {
    stadiumReactionType = type;
    stadiumReactionTimer = type === 'goal' ? 260 : type === 'boo' ? 150 : 110;
    if (type === 'goal') {
        stadiumExcitement = 1;
        stadiumWaveTimer = Math.max(stadiumWaveTimer, 420);
        for (let i = 0; i < 5; i++) spawnConfettiRain(90 + i * 180, 22);
    } else if (type === 'save' || type === 'ooh') {
        stadiumExcitement = Math.max(stadiumExcitement, 0.82);
    } else if (type === 'boo') {
        stadiumExcitement = Math.max(stadiumExcitement, 0.68);
    }
    if (audioManager && typeof audioManager.playEffect === 'function') {
        audioManager.playEffect(type === 'goal' ? 'goal' : type, 0.9);
    }
}

function resetStadiumMatchState() {
    stadiumExcitement = 0.38;
    stadiumReactionTimer = 0;
    stadiumReactionType = null;
    stadiumWaveTimer = 0;
    stadiumWaveNext = 720;
    stadiumFlashes = [];
    goalPresentation = null;
    stadiumLastWhistle = 0;
    crowdFans = [];
    ensureStadiumTexture();
}

// Atualiza empolgação visual/sonora a partir do perigo real da jogada.
function updateStadiumAmbience() {
    stadiumFrame++;
    let target = 0.18;

    if (matchState === 'INTRO_WALK' || matchState === 'INTRO_LINEUP' || matchState === 'INTRO_ROSTERS' || matchState === 'INTRO_DISPERSE') {
        target = 0.52;
    } else if (matchState === 'PENALTIES') {
        target = penaltyShootout && penaltyShootout.phase === 'AIM' ? 0.2 : 0.62;
    } else if (matchState === 'HALFTIME') {
        target = 0.3;
    } else if (matchState === 'FULLTIME') {
        target = 0.58;
    } else if (matchState === 'PLAYING') {
        target = 0.24;
        if (isGoalScored) {
            target = 1;
        } else if (ball.owner) {
            const progress = ((ball.x - FIELD_MID_X) * ball.owner.attackDir) / (FIELD_W / 2);
            target = 0.25 + clamp((progress + 0.18) / 1.18, 0, 1) * 0.55;
            const enemyGoalX = ball.owner.teamId === teamDefendingLeft ? FIELD_RIGHT : FIELD_LEFT;
            if (Math.abs(ball.x - enemyGoalX) < PENALTY_BOX_DEPTH &&
                Math.abs(ball.y - FIELD_MID_Y) < PENALTY_BOX_HALF_H) target = Math.max(target, 0.86);
        } else {
            const speed = Math.hypot(ball.vx, ball.vy);
            const towardRight = ball.vx > 2.2;
            const towardLeft = ball.vx < -2.2;
            const distGoal = towardRight ? FIELD_RIGHT - ball.x : towardLeft ? ball.x - FIELD_LEFT : Infinity;
            if (speed > 5 && distGoal < 760 && Math.abs(ball.y - FIELD_MID_Y) < 540) {
                target = Math.max(target, 0.58 + clamp(1 - distGoal / 620, 0, 1) * 0.36);
            }
        }
    }

    if (stadiumReactionTimer > 0) {
        stadiumReactionTimer--;
        target = Math.max(target, stadiumReactionType === 'goal' ? 1 : 0.72);
    }
    stadiumExcitement = lerp(stadiumExcitement, target, target > stadiumExcitement ? 0.055 : 0.018);

    if (stadiumWaveTimer > 0) stadiumWaveTimer--;
    else if (matchState === 'PLAYING' || matchState.startsWith('INTRO_')) {
        stadiumWaveNext--;
        if (stadiumWaveNext <= 0) {
            if (stadiumExcitement > 0.42 || Math.random() < 0.35) stadiumWaveTimer = 420;
            stadiumWaveNext = 900 + Math.floor(Math.random() * 900);
        }
    }

    stadiumFlashes.forEach(flash => flash.life--);
    stadiumFlashes = stadiumFlashes.filter(flash => flash.life > 0);
    const flashChance = 0.006 + stadiumExcitement * 0.035 + (isGoalScored ? 0.08 : 0);
    if ((matchState === 'PLAYING' || matchState === 'PENALTIES' || matchState.startsWith('INTRO_')) &&
        Math.random() < flashChance && crowdFans.length) {
        const fan = crowdFans[Math.floor(Math.random() * crowdFans.length)];
        stadiumFlashes.push({ x: fan.x, y: fan.y - 8, life: 7 });
    }

    // Apitos do juiz (falta/cartão/impedimento/VAR) detectados pela subida
    // do contador visual, sem espalhar chamadas de áudio pelo código.
    if (typeof referee !== 'undefined') {
        if (referee.whistle > stadiumLastWhistle + 8 && matchState === 'PLAYING') {
            if (audioManager && typeof audioManager.playEffect === 'function') audioManager.playEffect('whistle', 0.85);
        }
        stadiumLastWhistle = referee.whistle;
    }

    if (audioManager && audioManager.currentTrack === 'MATCH' &&
        typeof audioManager.setCrowdIntensity === 'function') {
        audioManager.setCrowdIntensity(stadiumExcitement);
    }
}

function startGoalPresentation(scoringTeam, side) {
    let scorer = ball.lastKickPlayer && ball.lastKickPlayer.teamId === scoringTeam
        ? ball.lastKickPlayer : null;
    const teammates = allPlayers.filter(p => p.teamId === scoringTeam && !p.isSentOff);
    if (!scorer) {
        scorer = teammates
            .filter(p => p.role !== 'GK')
            .sort((a, b) => Math.hypot(a.x - ball.x, a.y - ball.y) - Math.hypot(b.x - ball.x, b.y - ball.y))[0] || teammates[0];
    }
    const mate = teammates
        .filter(p => p !== scorer && p.role !== 'GK')
        .sort((a, b) => Math.hypot(a.x - scorer.x, a.y - scorer.y) - Math.hypot(b.x - scorer.x, b.y - scorer.y))[0] || null;
    goalPresentation = {
        teamId: scoringTeam,
        side,
        scorer,
        mate,
        totalFrames: 190,
    };
    stadiumReaction('goal', scoringTeam);
    if (audioManager && typeof audioManager.playEffect === 'function') audioManager.playEffect('net', 0.9);
}

function drawGoalPresentationBackdrop(time) {
    const team = goalPresentation.teamId === 1 ? myTeamData : oppTeamData;
    const other = goalPresentation.teamId === 1 ? oppTeamData : myTeamData;
    const sky = ctx.createLinearGradient(0, 0, 0, canvas.height);
    sky.addColorStop(0, '#07111f');
    sky.addColorStop(0.58, '#13243a');
    sky.addColorStop(0.59, '#1d8f43');
    sky.addColorStop(1, '#146b32');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Arquibancada lateral em camadas, com torcida pulando.
    for (let row = 0; row < 11; row++) {
        const y = 42 + row * 27;
        ctx.fillStyle = row % 2 ? '#1c2a3a' : '#24364a';
        ctx.fillRect(0, y, canvas.width, 27);
        for (let x = 8 + (row % 2) * 7; x < canvas.width; x += 15) {
            const seed = Math.sin(x * 12.9898 + row * 78.233) * 43758.5453;
            const r = seed - Math.floor(seed);
            const bounce = Math.abs(Math.sin(time * 7 + x * 0.08 + row)) * 5;
            ctx.fillStyle = r < 0.48 ? team.shirt : r < 0.62 ? team.trim : r < 0.72 && other ? other.shirt :
                r < 0.84 ? '#f2f2f2' : ['#e0a97a', '#c88958', '#8d5a3b'][Math.floor(r * 10) % 3];
            ctx.fillRect(x, y + 8 - bounce, 6, 9);
            ctx.fillStyle = '#e0a97a';
            ctx.fillRect(x + 1, y + 3 - bounce, 4, 4);
        }
    }
    drawStadiumBanner(ctx, 255, 132, 390, 40, team.name,
        team.shirt, isLightColor(team.shirt) ? '#111111' : '#ffffff');

    // Placas e gramado da lateral.
    STADIUM_ADS.slice(0, 5).forEach((ad, i) => {
        drawAdBoard(ctx, i * 180, 342, 180, 42, ad);
    });
    ctx.fillStyle = '#1d8f43';
    ctx.fillRect(0, 384, canvas.width, canvas.height - 384);
    for (let i = -2; i < 9; i++) {
        ctx.fillStyle = i % 2 ? 'rgba(255,255,255,0.07)' : 'rgba(0,80,35,0.12)';
        ctx.beginPath();
        ctx.moveTo(i * 150, canvas.height);
        ctx.lineTo(i * 150 + 150, canvas.height);
        ctx.lineTo(i * 150 + 260, 384);
        ctx.lineTo(i * 150 + 110, 384);
        ctx.closePath(); ctx.fill();
    }
    ctx.strokeStyle = 'rgba(255,255,255,0.9)';
    ctx.lineWidth = 5;
    ctx.beginPath(); ctx.moveTo(0, 516); ctx.lineTo(canvas.width, 478); ctx.stroke();

    // Refletores da cena.
    [70, canvas.width - 70].forEach(x => {
        const glow = ctx.createRadialGradient(x, 48, 2, x, 48, 120);
        glow.addColorStop(0, 'rgba(255,255,220,0.42)');
        glow.addColorStop(1, 'rgba(255,255,220,0)');
        ctx.fillStyle = glow;
        ctx.fillRect(x - 125, -70, 250, 240);
        ctx.fillStyle = '#111820';
        ctx.fillRect(x - 42, 24, 84, 42);
        for (let row = 0; row < 3; row++) {
            for (let col = 0; col < 5; col++) {
                ctx.fillStyle = '#fffbd0';
                ctx.beginPath(); ctx.arc(x - 30 + col * 15, 34 + row * 13, 4.5, 0, Math.PI * 2); ctx.fill();
            }
        }
    });
}

const presentationSpriteCache = new Map();
function drawPresentationPlayer(player, x, groundY, height, pose, flip, view) {
    if (!player) return;
    // Cena do gol com o modelo novo do pack (a folha já traz a sombra).
    if (typeof drawPlayerSpriteV2 === 'function') {
        const dir = view === 'back' ? 4
            : view === 'diagBack' ? (flip ? 5 : 3)
            : view === 'side' ? (flip ? 6 : 2)
            : view === 'diagFront' ? (flip ? 7 : 1) : 0;
        const drew = drawPlayerSpriteV2(ctx, x, groundY, height, {
            dir, pose, flip: !!flip, smooth: false,
            phase: player.animPhase || 0,
            number: player.number, skin: player.skinTone, hair: player.hairColor,
            longSleeve: player.role === 'GK', gloves: player.role === 'GK',
            kit: {
                shirt: player.shirt, shirt2: player.shirt2, pattern: player.kitPattern,
                shorts: player.shorts, sock: player.sock, trim: player.trim,
            },
        });
        if (drew) return;
    }
    if (typeof drawPlayer96 !== 'function') return;
    ctx.fillStyle = 'rgba(0,0,0,0.38)';
    ctx.beginPath();
    ctx.ellipse(x, groundY + 4, height * 0.30, height * 0.055, 0, 0, Math.PI * 2);
    ctx.fill();

    // Renderiza o modelo 96 em baixa resolução e amplia sem suavizar:
    // pixel art de verdade, igual ao jogador em campo, sem virar vetor.
    const kit = {
        shirt: player.shirt, shirt2: player.shirt2, pattern: player.kitPattern,
        shorts: player.shorts, sock: player.sock, trim: player.trim,
    };
    const key = [height, pose, flip ? 1 : 0, view || 'front', player.number, player.skinTone,
        player.hairColor, kit.shirt, kit.shirt2, kit.pattern, kit.shorts,
        kit.sock, kit.trim].join('|');
    let spr = presentationSpriteCache.get(key);
    if (!spr) {
        if (presentationSpriteCache.size > 80) presentationSpriteCache.clear();
        const PIXEL = 2.6; // cada "pixel" do sprite vira 2,6px na tela
        const lowH = Math.round(height / PIXEL);
        const lowW = Math.round(height * 0.92 / PIXEL);
        const c = document.createElement('canvas');
        c.width = lowW; c.height = Math.round(lowH * 1.18);
        const g = c.getContext('2d');
        drawPlayer96(g, lowW / 2, c.height - lowH * 0.10, lowH, {
            view: view || 'front', pose, flip: !!flip, phase: pose === 'run' ? 0.9 : 0,
            number: player.number, skin: player.skinTone, hair: player.hairColor,
            longSleeve: player.role === 'GK', gloves: player.role === 'GK', kit,
        });
        spr = { c, w: lowW * PIXEL, h: c.height * PIXEL };
        presentationSpriteCache.set(key, spr);
    }
    ctx.save();
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(spr.c, Math.round(x - spr.w / 2),
        Math.round(groundY + height * 0.10 - spr.h), Math.round(spr.w), Math.round(spr.h));
    ctx.restore();
}

// Corte de comemoração lateral estilo 96. Retorna true quando a cena está
// na tela; o fluxo de replay/saída continua sendo o de sempre.
function drawGoalPresentation() {
    if (!goalPresentation || matchState !== 'PLAYING' || !isGoalScored ||
        replayActive || goalCelebrationTimer <= 0) return false;

    const total = goalPresentation.totalFrames;
    const elapsed = clamp(total - goalCelebrationTimer, 0, total);
    const progress = elapsed / total;
    const time = Date.now() / 1000;
    const team = goalPresentation.teamId === 1 ? myTeamData : oppTeamData;
    const scorer = goalPresentation.scorer;
    const mate = goalPresentation.mate;

    ctx.save();
    resetTransform();
    drawGoalPresentationBackdrop(time);

    const slideT = clamp(progress / 0.42, 0, 1);
    const slideEase = 1 - Math.pow(1 - slideT, 3);
    const scorerX = lerp(300, 405, slideEase);
    const groundY = 538;
    if (progress < 0.46) {
        // Fase 1: autor deslizando de joelhos, um braço levantado;
        // companheiro ainda correndo para chegar, sem comemorar em V.
        // Rastro do deslize no gramado.
        ctx.save();
        ctx.strokeStyle = 'rgba(255,255,255,0.55)';
        ctx.lineWidth = 4;
        ctx.lineCap = 'round';
        [-46, -30, -14].forEach((dy, i) => {
            ctx.beginPath();
            ctx.moveTo(scorerX - 118 + i * 18, groundY + dy * 0.18);
            ctx.lineTo(scorerX - 42 + i * 10, groundY + dy * 0.18);
            ctx.stroke();
        });
        ctx.restore();
        drawPresentationPlayer(scorer, scorerX, groundY, 178, 'goalSlide', false, 'front');
        if (mate) {
            const mateX = lerp(735, 625, clamp(progress / 0.46, 0, 1));
            drawPresentationPlayer(mate, mateX, groundY, 164, 'run', true, 'side');
        }
    } else {
        // Fase 2: autor em pé de braços em V, companheiro junto no mesmo gesto.
        const bounce = Math.abs(Math.sin(time * 7)) * 10;
        drawPresentationPlayer(scorer, 405, groundY - bounce, 186, 'celebrate', false);
        if (mate) {
            const mateBounce = Math.abs(Math.sin(time * 7 + 1.4)) * 8;
            drawPresentationPlayer(mate, 600, groundY - mateBounce, 170, 'celebrate', true);
        }
    }

    // GOOL gigante com entrada elástica.
    const pop = progress < 0.16 ? 0.55 + (progress / 0.16) * 0.58 : 1.13 - Math.min(0.13, (progress - 0.16) * 0.35);
    ctx.save();
    ctx.translate(canvas.width / 2, 92);
    ctx.scale(pop, pop);
    ctx.font = '92px "Press Start 2P"';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 14;
    ctx.strokeStyle = '#07111f';
    ctx.strokeText('GOOL', 0, 0);
    ctx.fillStyle = '#ffea00';
    ctx.fillText('GOOL', 0, 0);
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.font = '92px "Press Start 2P"';
    ctx.fillText('GOOL', -3, -4);
    ctx.restore();

    // Autor, time e placar em faixa de transmissão.
    ctx.fillStyle = 'rgba(5,10,22,0.92)';
    ctx.fillRect(0, canvas.height - 58, canvas.width, 58);
    ctx.fillStyle = team.shirt;
    ctx.fillRect(0, canvas.height - 58, 14, 58);
    const scorerText = scorer ? `#${scorer.number} ${scorer.pname.toUpperCase()}` : team.name;
    pixelText(scorerText, 34, canvas.height - 38, 17, '#ffffff', 'left');
    pixelText(team.name, 34, canvas.height - 15, 10, '#ffea00', 'left');
    pixelText(`${teamAbbr(myTeamData)} ${scoreMyTeam} x ${scoreOppTeam} ${teamAbbr(oppTeamData)}`,
        canvas.width - 28, canvas.height - 29, 17, '#ffffff', 'right');

    drawParticles();
    ctx.restore();
    return true;
}

function drawStadiumIntroOverlay() {
    if (matchState !== 'INTRO_WALK' && matchState !== 'INTRO_LINEUP') return;
    if (!myTeamData || !oppTeamData) return;
    ctx.save();
    ctx.fillStyle = 'rgba(4,12,20,0.88)';
    ctx.fillRect(170, 72, canvas.width - 340, 58);
    ctx.strokeStyle = '#FFD84D'; ctx.lineWidth = 2;
    ctx.strokeRect(170, 72, canvas.width - 340, 58);
    drawCrest(215, 101, 34, myTeamData);
    drawCrest(canvas.width - 215, 101, 34, oppTeamData);
    pixelText((myTeamData.name || '').toUpperCase(), 246, 96, 14, '#FFFFFF', 'left');
    pixelText((oppTeamData.name || '').toUpperCase(), canvas.width - 246, 96, 14, '#FFFFFF', 'right');
    pixelText('X', canvas.width / 2, 96, 16, '#FFD84D', 'center');
    pixelText('ENTRADA DAS EQUIPES', canvas.width / 2, 118, 9, '#BFE3FF', 'center');
    ctx.restore();
}
