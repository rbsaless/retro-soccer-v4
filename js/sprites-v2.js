// ======================================================
// JOGADOR SPRITES V2 (pack enviado pelo Rômulo)
// Folhas na resolução original 2560x1536 (quantização leve de 256
// cores, sem reduzir): quadro 160x192, grade 16 colunas x 8 linhas.
// Linhas = 8 direções; colunas = parado(2), correndo(8), chute(4),
// comemorando(2). Pés em y=178 do quadro. Desenho sem suavização
// (nearest-neighbor) p/ manter o pixel art nítido da prévia do pack.
// A folha-base é escolhida pelo padrão do uniforme e recolorida
// quadro a quadro (com cache) para as cores do time, preservando
// o sombreamento. Se as folhas não carregarem, retorna false e
// quem chamou usa o modelo desenhado por código (drawPlayer96).
// ======================================================
(function () {
    const FRAME_W = 160, FRAME_H = 192, FEET_Y = 178, BODY_H = 150; // corpo ~y28..178
    // Versão nas URLs: força baixar as folhas novas mesmo se o navegador
    // tiver em cache as antigas (1280x768) da versão anterior da branch.
    const SHEET_VERSION = '?v=3';
    const BASES = {
        rubro_negro: {
            src: 'assets/sprites/sprites_v2_rubro_negro.png' + SHEET_VERSION,
            skin: [150, 96, 66], hair: [34, 25, 22],
        },
        amarelo: {
            src: 'assets/sprites/sprites_v2_amarelo.png' + SHEET_VERSION,
            skin: [190, 130, 90], hair: [66, 44, 28],
        },
        azul: {
            src: 'assets/sprites/sprites_v2_azul.png' + SHEET_VERSION,
            skin: [222, 170, 130], hair: [150, 108, 60],
        },
    };
    const images = {}, extraImages = {};
    let sheetsLoaded = 0, sheetsFailed = 0;
    const SHEETS_TOTAL = Object.keys(BASES).length * 2;
    function trackSheet(img, src) {
        let retried = false;
        img.onload = () => {
            if (imgReady(img)) { sheetsLoaded++; return; }
            // Carregou mas não é uma folha válida (ex.: cache estranho):
            // tenta uma vez com cache-bust antes de desistir.
            if (!retried) { retried = true; img.src = src + '&retry=1'; return; }
            sheetsFailed++;
            console.error('[sprites-v2] Folha inválida:', src, img.naturalWidth, img.naturalHeight);
        };
        img.onerror = () => {
            if (!retried) { retried = true; img.src = src + '&retry=1'; return; }
            sheetsFailed++;
            console.error('[sprites-v2] Falha ao carregar folha:', src);
        };
        img.src = src;
        if (img.decode) img.decode().catch(() => {});
        return img;
    }
    Object.keys(BASES).forEach(name => {
        try {
            const img = new Image();
            img.decoding = 'async';
            img.crossOrigin = 'anonymous'; // sem isso o canvas fica 'tainted' e getImageData lanca, caindo no modelo antigo
            images[name] = trackSheet(img, BASES[name].src);
            const extra = new Image();
            extra.decoding = 'async';
            extra.crossOrigin = 'anonymous';
            extraImages[name] = trackSheet(extra, BASES[name].src.replace('.png', '_extra.png'));
        } catch (e) { images[name] = null; extraImages[name] = null; sheetsFailed += 2; }
    });
    // 'loading' enquanto alguma folha ainda baixa (a entrada/partida
    // espera, em vez de cair no modelo antigo); 'error' se alguma
    // falhar (aí o fallback antigo assume, sem travar o jogo).
    function sheetsStatus() {
        if (sheetsFailed > 0) return 'error';
        if (sheetsLoaded >= SHEETS_TOTAL) return 'ready';
        return 'loading';
    }

    // Tolerante à resolução: aceita folha 2560x1536 (quadro 160x192) e
    // também a antiga 1280x768 (quadro 80x96) vinda de cache. Nunca cair
    // no modelo antigo só porque a folha veio em outra resolução.
    function imgReady(img) {
        if (!img || !img.complete || !img.naturalWidth || !img.naturalHeight) return false;
        const fw = img.naturalWidth / 16, fh = img.naturalHeight / 8;
        return fw >= 40 && fh >= 48 && Math.abs(fw / fh - FRAME_W / FRAME_H) < 0.08;
    }
    // Escala da folha real em relação à original (1 = 2560, 0.5 = 1280).
    function sheetScale(img) {
        return img && img.naturalWidth ? img.naturalWidth / (FRAME_W * 16) : 1;
    }
    function baseReady(name) { return imgReady(images[name]); }
    function extraReady(name) { return imgReady(extraImages[name]); }
    function anyReady() { return Object.keys(BASES).every(n => baseReady(n) && extraReady(n)); }

    function hexRgb(hex) {
        const n = parseInt(String(hex || '#000000').replace('#', ''), 16);
        return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
    }
    function lum(r, g, b) { return 0.299 * r + 0.587 * g + 0.114 * b; }

    // Folha-base pelo padrão/cor: hoops usa a rubro-negra (listras já
    // desenhadas); camisa azul/verde/ciano usa a azul; o resto, a amarela.
    function pickBase(kit) {
        if (kit.pattern === 'hoops') return 'rubro_negro';
        const [r, g, b] = hexRgb(kit.shirt);
        if (b > r * 1.25 && b >= g * 0.9) return 'azul';
        if (g > r * 1.3 && g > b) return 'azul';
        return 'amarelo';
    }

    // Cor do padrão num ponto do tronco (coordenadas da folha original
    // 160x192): decide camisa x segunda cor p/ stripes/sash/referee e
    // para apagar o número embutido sem deixar buraco.
    function patternIsSecond(kit, dir, x, y) {
        if (kit.pattern === 'stripes') {
            if (dir === 2 || dir === 6) return Math.floor((x - 62) / 9) % 2 === 0;
            return Math.floor((x - 46) / 13) % 2 === 0;
        }
        if (kit.pattern === 'sash') {
            if (dir === 2 || dir === 6) return Math.abs(y - 84) < 11;
            return Math.abs((y - 58) - (x - 54) * 0.92) < 10;
        }
        if (kit.pattern === 'referee') return y > 76 && y < 90;
        return false;
    }

    // Classifica um pixel da folha-base num material do uniforme.
    // x/y em coordenadas da folha original (160x192 por quadro).
    function classify(base, dir, r, g, b, a, x, y) {
        if (a < 12) return null;
        const L = lum(r, g, b);
        const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
        const sat = mx ? (mx - mn) / mx : 0;
        const cx = Math.abs(x - 80);
        const back = dir === 3 || dir === 4 || dir === 5;

        // Sombra projetada e contorno: neutros escuros/semitransparentes
        // na parte de baixo do quadro ficam como estão.
        if (y > 158 && sat < 0.32 && L < 95) return 'keep';
        if (a < 170 && L < 85 && sat < 0.4) return 'keep';

        const isRed = r > 85 && r > g * 1.45 && r > b * 1.45;
        const isYellow = r > 125 && g > 85 && b < Math.min(r, g) * 0.58;
        const isBlue = b > 65 && b > r * 1.3 && b > g * 1.12;
        const isGreen = g > 75 && g > r * 1.25 && g > b * 1.15;
        const isWhite = sat < 0.20 && L > 132;
        const isDark = sat < 0.30 && L < 88;
        const skinLike = r > g && g > b && r / Math.max(1, b) > 1.22 &&
            r / Math.max(1, b) < 2.9 && g / Math.max(1, b) > 1.05 &&
            g / Math.max(1, b) < 2.0 && L > 42 && L < 205 && !isRed && !isYellow;

        // Cabeça: cabelo x pele (braços erguidos ficam fora do centro).
        if (y < 60 && cx < 27) {
            if (isWhite && L > 165) return 'keep'; // branco do olho
            if (isDark || L < 78) return 'hair';
            return 'skin';
        }

        if (base === 'rubro_negro') {
            if (isRed) return y < 116 ? 'shirt' : 'sock';
            if (isDark && y >= 54 && y < 118 && cx < 40) return 'stripe';
            if (isWhite) {
                if (back && y >= 60 && y < 100 && cx < 26) return 'numberErase';
                return y >= 100 ? 'shorts' : 'trim';
            }
        } else if (base === 'amarelo') {
            if (isYellow) return 'shirt';
            if (isBlue) {
                if (back && y >= 58 && y < 100 && cx < 28) return 'numberErase';
                return y >= 96 ? 'shorts' : 'trim';
            }
            if (isGreen) return 'trim';
            if (isWhite) {
                if (back && y >= 60 && y < 100 && cx < 26) return 'numberErase';
                return y >= 130 ? 'sock' : 'trim';
            }
        } else { // azul
            if (isBlue) return y < 116 ? 'shirt' : 'sock';
            if (isWhite) {
                if (back && y >= 60 && y < 100 && cx < 26) return 'numberErase';
                return y >= 100 ? 'shorts' : 'trim';
            }
        }
        if (skinLike) return 'skin';
        if (isDark) return y < 62 && cx < 30 ? 'hair' : 'keep';
        if (isWhite) return y >= 128 ? 'sock' : 'trim';
        return 'keep';
    }

    const frameCache = new Map();
    const FRAME_CACHE_MAX = 600; // quadros em resolução cheia: teto de memória

    function recoloredFrame(base, dir, col, kit, skinHex, hairHex, longSleeve, extra) {
        const sheetImg = extra ? extraImages[base] : images[base];
        const key = [base, extra ? 'x' : '', sheetImg ? sheetImg.naturalWidth : 0, dir, col, kit.shirt, kit.shirt2, kit.pattern,
            kit.shorts, kit.sock, kit.trim, skinHex, hairHex,
            longSleeve ? 1 : 0].join('|');
        let spr = frameCache.get(key);
        if (spr) return spr;
        if (extra ? !extraReady(base) : !baseReady(base)) return null;
        try {
            const c = document.createElement('canvas');
            c.width = FRAME_W; c.height = FRAME_H;
            const g = c.getContext('2d', { willReadFrequently: true });
            const ss = sheetScale(sheetImg);
            g.imageSmoothingEnabled = ss < 1; // folha antiga menor: amplia suave p/ o quadro cheio
            g.drawImage(sheetImg, col * FRAME_W * ss, dir * FRAME_H * ss, FRAME_W * ss, FRAME_H * ss,
                0, 0, FRAME_W, FRAME_H);
            const img = g.getImageData(0, 0, FRAME_W, FRAME_H);
            const d = img.data;
            const targets = {
                shirt: hexRgb(kit.shirt), shirt2: hexRgb(kit.shirt2 || kit.trim),
                shorts: hexRgb(kit.shorts), sock: hexRgb(kit.sock),
                trim: hexRgb(kit.trim), skin: hexRgb(skinHex), hair: hexRgb(hairHex),
            };
            const srcLum = {
                shirt: base === 'rubro_negro' ? 62 : base === 'amarelo' ? 182 : 78,
                stripe: 27, shorts: base === 'amarelo' ? 58 : 235,
                sock: base === 'amarelo' ? 233 : base === 'azul' ? 48 : 58,
                trim: 238, skin: lum(...BASES[base].skin), hair: lum(...BASES[base].hair),
            };
            for (let py = 0; py < FRAME_H; py++) {
                for (let px = 0; px < FRAME_W; px++) {
                    const i = (py * FRAME_W + px) * 4;
                    const a = d[i + 3];
                    if (a < 12) continue;
                    const x = px, y = py; // coords da folha original 160x192
                    let mat = classify(base, dir, d[i], d[i + 1], d[i + 2], a, x, y);
                    if (mat === 'keep') {
                        // Contorno marcado como na prévia: escurece e
                        // firma o alfa do fio escuro (sombra fica intacta).
                        if (y <= 158 && a < 210 && lum(d[i], d[i + 1], d[i + 2]) < 95) {
                            d[i] *= 0.72; d[i + 1] *= 0.72; d[i + 2] *= 0.72;
                            d[i + 3] = Math.min(255, a * 1.7);
                        }
                        continue;
                    }
                    if (!mat) continue;
                    // Goleiro: manga comprida (braço vira camisa) e luva
                    // branca na mão.
                    if (longSleeve && mat === 'skin' && y >= 54 && y < 118 &&
                        Math.abs(x - 80) > 25) {
                        mat = y > 98 ? 'glove' : 'shirt';
                    }
                    let target, ref;
                    if (mat === 'stripe') { target = targets.shirt2; ref = srcLum.stripe; }
                    else if (mat === 'numberErase') {
                        target = patternIsSecond(kit, dir, x, y) ? targets.shirt2 : targets.shirt;
                        ref = 150;
                    } else if (mat === 'shirt' && patternIsSecond(kit, dir, x, y) &&
                        y >= 54 && y < 118) {
                        target = targets.shirt2; ref = srcLum.shirt;
                    } else if (mat === 'glove') { target = [244, 244, 244]; ref = srcLum.skin; }
                    else { target = targets[mat]; ref = srcLum[mat] || 128; }
                    if (!target) continue;
                    // Preserva o sombreamento: escala a cor-alvo pela
                    // luminância do pixel original.
                    // Contraste um pouco maior que o sombreamento cru,
                    // p/ cor chapada e viva como na prévia (sem lavar).
                    let f = Math.max(0.26, Math.min(1.45, lum(d[i], d[i + 1], d[i + 2]) / Math.max(18, ref)));
                    f = Math.pow(f, 1.18) * 1.04;
                    let rr = target[0] * f, gg = target[1] * f, bb = target[2] * f;
                    const avg = (rr + gg + bb) / 3, satBoost = 1.16;
                    d[i] = Math.max(0, Math.min(255, avg + (rr - avg) * satBoost));
                    d[i + 1] = Math.max(0, Math.min(255, avg + (gg - avg) * satBoost));
                    d[i + 2] = Math.max(0, Math.min(255, avg + (bb - avg) * satBoost));
                }
            }
            g.putImageData(img, 0, 0);
            // Variantes no tamanho exato de exibição (cache por tamanho):
            // reduzir 160x192 -> ~69x82 com nearest gera pixels irregulares
            // (borrão/serrilhado); a redução em etapas com suavização de
            // qualidade preserva contorno e detalhe nítidos.
            spr = { full: c, variants: new Map() };
            if (frameCache.size >= FRAME_CACHE_MAX) frameCache.clear();
            frameCache.set(key, spr);
            return spr;
        } catch (e) {
            return null;
        }
    }

    // Direção da folha a partir do vetor de movimento na tela:
    // 0=frente(baixo) 1=frente-direita 2=direita 3=costas-direita
    // 4=costas(cima) 5=costas-esquerda 6=esquerda 7=frente-esquerda.
    function dirFromScreen(svx, svy) {
        const ang = Math.atan2(svy, svx) * 180 / Math.PI;
        return ((Math.round((90 - ang) / 45) % 8) + 8) % 8;
    }

    // Troca de direção suave: anda no máximo um passo de 45° a cada
    // ~70ms em direção ao alvo, sem piscar entre direções vizinhas.
    function smoothDir(stateObj, targetDir) {
        if (!stateObj || typeof stateObj !== 'object') return targetDir;
        const now = (typeof performance !== 'undefined' && performance.now)
            ? performance.now() : Date.now();
        if (stateObj._spriteDir == null) {
            stateObj._spriteDir = targetDir;
            stateObj._spriteDirAt = now;
            return targetDir;
        }
        let diff = ((targetDir - stateObj._spriteDir + 12) % 8) - 4;
        if (diff !== 0 && now - (stateObj._spriteDirAt || 0) >= 70) {
            stateObj._spriteDir = (stateObj._spriteDir + Math.sign(diff) + 8) % 8;
            stateObj._spriteDirAt = now;
            diff = ((targetDir - stateObj._spriteDir + 12) % 8) - 4;
        }
        return stateObj._spriteDir;
    }

    // Coluna da folha por pose/tempo: [extra?, coluna]. Folha principal:
    // parado 0-1, corrida 2-9, chute 10-13, comemoração 14-15.
    // Folha extra: carrinho 0-3, queda 4-6, mergulho 7-9, cabeça 10-11,
    // passe 12-13, goleiro pronto 14-15.
    function frameColumn(o) {
        const pose = o.pose || 'stand';
        const now = Date.now();
        const elapsed = (o.poseDuration || 0) - (o.poseTimer == null ? (o.poseDuration || 0) : o.poseTimer);
        if (pose === 'run') {
            const phase = o.phase || 0;
            return [false, 2 + ((Math.floor(phase / (Math.PI * 2) * 8) % 8) + 8) % 8];
        }
        if (pose === 'kickPrep') return [false, (o.charge || 0) < 0.45 ? 10 : 11];
        if (pose === 'kick' || pose === 'shoot') {
            if (elapsed < 2) return [false, 10];       // preparação
            if (elapsed < 4) return [false, 11];       // balanço
            if (elapsed < 8) return [false, 12];       // contato
            return [false, 13];                        // sequência
        }
        if (pose === 'pass') return [true, elapsed < 5 ? 12 : 13];
        if (pose === 'header') return [true, elapsed < 6 ? 10 : 11];
        if (pose === 'tackle') {
            if (elapsed < 3) return [true, 0];         // entrada
            if (elapsed < 9) return [true, 1];         // deslize
            if (elapsed < 13) return [true, 2];        // deslize fundo
            return [true, 3];                          // recuperação
        }
        if (pose === 'fall') {
            if (elapsed < 8) return [true, 4];         // caindo
            if (elapsed < 34) return [true, 5];        // caído
            return [true, 6];                          // levantando
        }
        if (pose === 'gkDive') {
            const t = o.diveProgress != null ? o.diveProgress
                : (o.poseDuration ? elapsed / o.poseDuration : 0.5);
            if (t < 0.22) return [true, 7];            // impulso
            if (t < 0.72) return [true, 8];            // voo estendido
            return [true, 9];                          // queda no chão
        }
        if (pose === 'gkReady') return [true, 14 + (Math.floor(now / 520 + (o.phase || 0)) % 2)];
        if (pose === 'celebrate' || pose === 'goalSlide' || pose === 'card') {
            return [false, 14 + (Math.floor(now / 260 + (o.phase || 0)) % 2)];
        }
        // parado: respiro de 2 quadros
        return [false, Math.floor(now / 650 + (o.phase || 0)) % 2];
    }

    function displayVariant(spr, pw, ph) {
        const key = pw + 'x' + ph;
        let v = spr.variants.get(key);
        if (v) return v;
        let src = spr.full;
        // Redução em etapas (metade por vez) com suavização: muito mais
        // limpa que um único drawImage reduzindo ou nearest.
        while (src.width > pw * 2 && src.height > ph * 2) {
            const step = document.createElement('canvas');
            step.width = Math.max(pw, Math.round(src.width / 2));
            step.height = Math.max(ph, Math.round(src.height / 2));
            const sg = step.getContext('2d');
            sg.imageSmoothingEnabled = true;
            if ('imageSmoothingQuality' in sg) sg.imageSmoothingQuality = 'high';
            sg.drawImage(src, 0, 0, step.width, step.height);
            src = step;
        }
        v = document.createElement('canvas');
        v.width = pw; v.height = ph;
        const vg = v.getContext('2d');
        // Ampliar (menu) mantém pixel art com nearest; reduzir, qualidade.
        vg.imageSmoothingEnabled = pw < FRAME_W || ph < FRAME_H;
        if ('imageSmoothingQuality' in vg) vg.imageSmoothingQuality = 'high';
        vg.drawImage(src, 0, 0, pw, ph);
        if (spr.variants.size >= 6) spr.variants.clear();
        spr.variants.set(key, v);
        return v;
    }

    // Desenha o jogador do pack. Retorna false se a folha ainda não
    // carregou (quem chamou usa o modelo antigo como fallback).
    function drawPlayerSpriteV2(ctx, x, groundY, height, o) {
        o = o || {};
        const kit = o.kit || { shirt: '#c40000', shirt2: '#141414', pattern: 'hoops', shorts: '#ffffff', sock: '#c40000', trim: '#ffffff' };
        const base = pickBase(kit);
        if (!baseReady(base)) return false;
        let dir = o.dir;
        if (dir == null) dir = dirFromScreen(o.svx == null ? 0 : o.svx, o.svy == null ? 1 : o.svy);
        if (o.smooth !== false) dir = smoothDir(o.stateObj, dir);
        const [extra, col] = frameColumn(o);
        const spr = recoloredFrame(base, dir, col, kit,
            o.skin || '#c88958', o.hair || '#1c1410', !!o.longSleeve, extra);
        if (!spr) return false;

        const scale = height / BODY_H;
        const dw = Math.round(FRAME_W * scale), dh = Math.round(FRAME_H * scale);
        // Escala física atual do contexto (RENDER_SCALE/DPR): a variante é
        // gerada nos pixels reais da tela e desenhada 1:1, sem reamostrar.
        let phys = 1;
        try { const t = ctx.getTransform(); phys = Math.hypot(t.a, t.b) || 1; } catch (e) { phys = 1; }
        const sprImg = displayVariant(spr,
            Math.max(8, Math.round(dw * phys)), Math.max(8, Math.round(dh * phys)));
        const pose = o.pose || 'stand';
        let rot = 0, yOff = 0;
        if (pose === 'goalSlide') { rot = (o.flip ? 1 : -1) * 0.30; yOff = height * 0.16; }
        else if (pose === 'celebrate' && col === 15) yOff = -height * 0.045; // pulinho

        ctx.save();
        // Posição encaixada na grade de pixels físicos: sem isso a variante
        // 1:1 cai entre pixels e o navegador suaviza (borra) o desenho.
        ctx.translate(Math.round(x * phys) / phys,
            Math.round((groundY + yOff) * phys) / phys);
        if (rot) ctx.rotate(rot);
        if (o.diveFlip) ctx.scale(-1, 1); // mergulho p/ o outro lado
        ctx.imageSmoothingEnabled = sprImg.width !== Math.round(dw * phys);
        ctx.drawImage(sprImg, -dw / 2, -FEET_Y * scale, dw, dh);

        // Número real nas costas (o embutido foi apagado na recolorização),
        // sempre legível, sem espelhar.
        if ((dir === 3 || dir === 4 || dir === 5) && kit.pattern !== 'referee' &&
            o.number != null && pose !== 'fall' && pose !== 'gkDive' && pose !== 'tackle' && pose !== 'header') {
            const nx = (dir === 3 ? height * 0.055 : dir === 5 ? -height * 0.055 : 0) * (o.diveFlip ? -1 : 1);
            const ny = -height * 0.665;
            const fs = height * (String(o.number).length > 1 ? 0.16 : 0.19);
            ctx.font = `${Math.round(fs)}px "Press Start 2P", Arial, sans-serif`;
            ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
            ctx.lineWidth = Math.max(1.4, fs * 0.16);
            ctx.strokeStyle = 'rgba(0,0,0,0.82)';
            ctx.strokeText(String(o.number), nx, ny);
            ctx.fillStyle = '#ffffff';
            ctx.fillText(String(o.number), nx, ny);
        }
        ctx.restore();
        return true;
    }

    window.drawPlayerSpriteV2 = drawPlayerSpriteV2;
    window.playerSpritesV2Ready = anyReady;
    window.playerSpritesV2Status = sheetsStatus;
    window.playerSpritesV2Debug = function () {
        const parts = Object.keys(BASES).map(n => {
            const a = images[n], b = extraImages[n];
            return n.slice(0, 4) + ':' + (a ? a.naturalWidth : 0) + '/' + (b ? b.naturalWidth : 0);
        });
        return 'sprites v6 ' + sheetsStatus() + ' ' + parts.join(' ');
    };
})();
