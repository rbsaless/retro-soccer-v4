// ======================================================
// SAÍDAS DE BOLA E REINÍCIOS
// ======================================================
// Lateral, tiro de meta e escanteio com último toque, reposicionamento,
// cobrança humana (setas + S/D) e cobrança automática da CPU. Durante o
// reinício o relógio fica parado e ninguém pode roubar a bola: os jogadores
// só correm para os pontos marcados até a cobrança sair.

let restartState = null;

function resetRestartState() {
    restartState = null;
}

function noteBallTouch(player, kind) {
    if (!player) return;
    ball.lastTouchPlayer = player;
    ball.lastTouchTeam = player.teamId;
    if (kind === 'kick' || kind === 'shot' || kind === 'pass' ||
        kind === 'launch' || kind === 'restart') {
        ball.lastKickPlayer = player;
    }
}

function restartTeamName(teamId) {
    const team = teamId === 1 ? myTeamData : oppTeamData;
    return team && team.name ? team.name : (teamId === 1 ? 'TIME 1' : 'TIME 2');
}

function restartAttackDir(teamId) {
    return teamId === teamDefendingLeft ? 1 : -1;
}

function restartGoalX(teamId) {
    return teamId === teamDefendingLeft ? FIELD_LEFT : FIELD_RIGHT;
}

function clampRestartPoint(x, y, margin) {
    const m = margin == null ? 24 : margin;
    return {
        x: clamp(x, FIELD_LEFT + m, FIELD_RIGHT - m),
        y: clamp(y, FIELD_TOP + m, FIELD_BOTTOM - m)
    };
}

function nearestRestartPlayer(teamId, x, y, predicate) {
    let best = null, bestDist = Infinity;
    allPlayers.forEach(p => {
        if (p.teamId !== teamId || p.isSentOff) return;
        if (predicate && !predicate(p)) return;
        const d = Math.hypot(p.x - x, p.y - y);
        if (d < bestDist) { bestDist = d; best = p; }
    });
    return best;
}

function restartBaseTarget(player, focusX, focusY, pull) {
    // Parte da posição da formação e aproxima o bloco do ponto do reinício,
    // sem teletransportar o time inteiro para cima da bola.
    const t = pull == null ? 0.34 : pull;
    return clampRestartPoint(
        lerp(player.baseX, focusX, t),
        lerp(player.baseY, focusY, t),
        player.role === 'GK' ? 18 : 34
    );
}

function buildThrowInTargets(state) {
    const targets = new Map();
    const inward = state.y <= FIELD_MID_Y ? 1 : -1;
    const dir = restartAttackDir(state.teamId);
    const mates = allPlayers
        .filter(p => p.teamId === state.teamId && p !== state.taker && p.role !== 'GK' && !p.isSentOff)
        .sort((a, b) => Math.hypot(a.x - state.x, a.y - state.y) - Math.hypot(b.x - state.x, b.y - state.y));
    const options = [
        { x: state.x + dir * 210, y: state.y + inward * 190 },
        { x: state.x - dir * 190, y: state.y + inward * 210 },
        { x: state.x + dir * 40, y: state.y + inward * 330 },
        { x: state.x + dir * 390, y: state.y + inward * 120 }
    ];
    mates.slice(0, options.length).forEach((p, i) => {
        targets.set(p, clampRestartPoint(options[i].x, options[i].y, 42));
    });
    allPlayers.forEach(p => {
        if (p === state.taker || targets.has(p) || p.isSentOff) return;
        if (p.role === 'GK') {
            targets.set(p, { x: restartGoalX(p.teamId) + restartAttackDir(p.teamId) * 34, y: FIELD_MID_Y });
            return;
        }
        let target = restartBaseTarget(p, state.x, state.y, p.teamId === state.teamId ? 0.30 : 0.38);
        if (p.teamId !== state.teamId) {
            // Adversário respeita uma distância mínima do cobrador.
            const dx = target.x - state.x, dy = target.y - state.y;
            const d = Math.hypot(dx, dy);
            if (d < 150) {
                const scale = 150 / Math.max(d, 1);
                target = clampRestartPoint(state.x + dx * scale, state.y + dy * scale + inward * 35, 42);
            }
        }
        targets.set(p, target);
    });
    return targets;
}

function buildGoalKickTargets(state) {
    const targets = new Map();
    const dir = restartAttackDir(state.teamId);
    const goalX = restartGoalX(state.teamId);
    const mates = allPlayers
        .filter(p => p.teamId === state.teamId && p !== state.taker && !p.isSentOff)
        .sort((a, b) => Math.abs(a.baseX - goalX) - Math.abs(b.baseX - goalX));
    const outlets = [
        { x: goalX + dir * 430, y: FIELD_TOP + 230 },
        { x: goalX + dir * 430, y: FIELD_BOTTOM - 230 },
        { x: goalX + dir * 650, y: FIELD_MID_Y - 330 },
        { x: goalX + dir * 650, y: FIELD_MID_Y + 330 },
        { x: goalX + dir * 900, y: FIELD_MID_Y }
    ];
    mates.slice(0, outlets.length).forEach((p, i) => {
        targets.set(p, clampRestartPoint(outlets[i].x, outlets[i].y, 48));
    });
    allPlayers.forEach(p => {
        if (p === state.taker || targets.has(p) || p.isSentOff) return;
        if (p.role === 'GK') {
            targets.set(p, { x: restartGoalX(p.teamId) + restartAttackDir(p.teamId) * 34, y: FIELD_MID_Y });
            return;
        }
        let target = restartBaseTarget(p, state.x, state.y, p.teamId === state.teamId ? 0.22 : 0.30);
        if (p.teamId !== state.teamId) {
            // Quem pressiona espera fora da grande área até a cobrança.
            const minX = goalX + dir * (PENALTY_BOX_DEPTH + 90);
            target.x = dir === 1 ? Math.max(target.x, minX) : Math.min(target.x, minX);
            target = clampRestartPoint(target.x, target.y, 42);
        }
        targets.set(p, target);
    });
    return targets;
}

function buildCornerTargets(state) {
    const targets = new Map();
    const attackingTeam = state.teamId;
    const defendingTeam = attackingTeam === 1 ? 2 : 1;
    const goalX = state.x <= FIELD_MID_X ? FIELD_LEFT : FIELD_RIGHT;
    const intoField = goalX === FIELD_LEFT ? 1 : -1;
    const side = state.y <= FIELD_MID_Y ? -1 : 1;

    const attackers = allPlayers
        .filter(p => p.teamId === attackingTeam && p !== state.taker && p.role !== 'GK' && !p.isSentOff)
        .sort((a, b) => {
            const rank = p => p.role === 'FWD' ? 0 : p.role === 'MID' ? 1 : 2;
            return rank(a) - rank(b) || b.overall - a.overall;
        });
    const attackSpots = [
        { x: goalX + intoField * 250, y: FIELD_MID_Y - 105 },
        { x: goalX + intoField * 330, y: FIELD_MID_Y + 95 },
        { x: goalX + intoField * 430, y: FIELD_MID_Y - 210 },
        { x: goalX + intoField * 470, y: FIELD_MID_Y + 230 },
        { x: goalX + intoField * 590, y: FIELD_MID_Y },
        { x: goalX + intoField * 690, y: FIELD_MID_Y + side * 310 },
        { x: goalX + intoField * 210, y: state.y - side * 230 }, // opção curta
        { x: FIELD_MID_X - intoField * 180, y: FIELD_MID_Y - side * 360 }
    ];
    attackers.slice(0, attackSpots.length).forEach((p, i) => {
        targets.set(p, clampRestartPoint(attackSpots[i].x, attackSpots[i].y, 42));
    });

    const defenders = allPlayers
        .filter(p => p.teamId === defendingTeam && p.role !== 'GK' && !p.isSentOff)
        .sort((a, b) => Math.hypot(a.x - goalX, a.y - FIELD_MID_Y) - Math.hypot(b.x - goalX, b.y - FIELD_MID_Y));
    const defendSpots = [
        { x: goalX + intoField * 105, y: FIELD_MID_Y + side * 92 },  // primeira trave
        { x: goalX + intoField * 225, y: FIELD_MID_Y - 80 },
        { x: goalX + intoField * 310, y: FIELD_MID_Y + 120 },
        { x: goalX + intoField * 420, y: FIELD_MID_Y - 190 },
        { x: goalX + intoField * 455, y: FIELD_MID_Y + 255 },
        { x: goalX + intoField * 610, y: FIELD_MID_Y - 40 },
        { x: goalX + intoField * 760, y: FIELD_MID_Y + side * 330 },
        { x: FIELD_MID_X + intoField * 160, y: FIELD_MID_Y - side * 300 }
    ];
    defenders.slice(0, defendSpots.length).forEach((p, i) => {
        targets.set(p, clampRestartPoint(defendSpots[i].x, defendSpots[i].y, 42));
    });

    allPlayers.forEach(p => {
        if (p === state.taker || targets.has(p) || p.isSentOff) return;
        if (p.role === 'GK') {
            const ownGoalX = restartGoalX(p.teamId);
            const out = restartAttackDir(p.teamId);
            targets.set(p, {
                x: ownGoalX + out * (p.teamId === defendingTeam ? 42 : 90),
                y: FIELD_MID_Y + (p.teamId === defendingTeam ? side * 28 : 0)
            });
            return;
        }
        targets.set(p, restartBaseTarget(p, state.x, state.y, 0.20));
    });
    return targets;
}

function startRestart(type, teamId, rawX, rawY, detail) {
    if (matchState !== 'PLAYING' || isGoalScored || restartState) return false;
    if (typeof varReview !== 'undefined' && varReview) return false;
    if (typeof offsideStoppage !== 'undefined' && offsideStoppage) return false;

    let x = rawX, y = rawY;
    if (type === 'THROW_IN') {
        y = rawY <= FIELD_MID_Y ? FIELD_TOP : FIELD_BOTTOM;
        x = clamp(rawX, FIELD_LEFT + 90, FIELD_RIGHT - 90);
    } else if (type === 'CORNER') {
        x = rawX <= FIELD_MID_X ? FIELD_LEFT : FIELD_RIGHT;
        y = rawY <= FIELD_MID_Y ? FIELD_TOP : FIELD_BOTTOM;
    } else if (type === 'GOAL_KICK') {
        const goalX = restartGoalX(teamId);
        const dir = restartAttackDir(teamId);
        x = goalX + dir * Math.min(118, GOAL_BOX_DEPTH - 42);
        y = FIELD_MID_Y + (rawY <= FIELD_MID_Y ? -92 : 92);
    }

    let taker = null;
    if (type === 'GOAL_KICK') {
        taker = nearestRestartPlayer(teamId, x, y, p => p.role === 'GK') ||
            nearestRestartPlayer(teamId, x, y, p => p.role !== 'GK');
    } else {
        taker = nearestRestartPlayer(teamId, x, y, p => p.role !== 'GK') ||
            nearestRestartPlayer(teamId, x, y, null);
    }
    if (!taker) return false;

    const state = {
        type, teamId, x, y, taker,
        phase: 'SETUP',
        timer: type === 'CORNER' ? 92 : 76,
        setupFrames: 0,
        readyTimer: 0,
        humanWait: 0,
        prevS: false,
        prevD: false,
        detail: detail || '',
        targets: new Map()
    };
    state.targets = type === 'THROW_IN' ? buildThrowInTargets(state)
        : type === 'GOAL_KICK' ? buildGoalKickTargets(state)
        : buildCornerTargets(state);
    restartState = state;

    // Bola parada no ponto exato do reinício; ninguém captura antes da hora.
    ball.owner = null;
    ball.intendedReceiver = null;
    ball.gkHands = false;
    ball.gkHoldTimer = 0;
    ball.kickoffIdleTimer = 0;
    ball.shotInfo = null;
    ball.isSupercharged = false;
    ball.x = x; ball.y = y; ball.z = 0;
    ball.vx = 0; ball.vy = 0; ball.vz = 0;
    ball.trail = [];
    globalPossession = teamId;
    if (typeof pendingOffside !== 'undefined') pendingOffside = null;

    allPlayers.forEach(p => {
        p.isChargingShoot = false;
        p.isChargingLongPass = false;
        p.chargeAmount = 0;
        p.kickCooldown = Math.max(p.kickCooldown, 18);
        p.decisionCooldown = Math.max(p.decisionCooldown, 18);
    });

    const label = type === 'THROW_IN' ? 'LATERAL' : type === 'GOAL_KICK' ? 'TIRO DE META' : 'ESCANTEIO';
    matchMessage = `${label} PARA ${restartTeamName(teamId).toUpperCase()}`;
    messageTimer = Math.max(messageTimer, 118);
    referee.whistle = Math.max(referee.whistle || 0, 48);
    if (typeof audioManager !== 'undefined' && audioManager.playEffect) {
        audioManager.playEffect('whistle', 0.55);
    }
    if (typeof stadiumReaction === 'function') {
        stadiumReaction(type === 'CORNER' ? 'danger' : 'ooh', teamId);
    }
    if (stats) {
        if (type === 'THROW_IN') stats[teamId === 1 ? 'throwIns1' : 'throwIns2']++;
        if (type === 'CORNER') stats[teamId === 1 ? 'corners1' : 'corners2']++;
        if (type === 'GOAL_KICK') stats[teamId === 1 ? 'goalKicks1' : 'goalKicks2']++;
    }
    if (teamId === 1 && typeof isHumanPlaying === 'function' && isHumanPlaying()) {
        activePlayer = taker;
    }
    return true;
}

function restartAimVector(state) {
    let ax = 0, ay = 0;
    if (typeof keys !== 'undefined') {
        if (keys.ArrowLeft) ax -= 1;
        if (keys.ArrowRight) ax += 1;
        if (keys.ArrowUp) ay -= 1;
        if (keys.ArrowDown) ay += 1;
    }
    if (ax !== 0 || ay !== 0) {
        const len = Math.hypot(ax, ay) || 1;
        return { x: ax / len, y: ay / len, explicit: true };
    }
    if (state.type === 'THROW_IN') {
        const inward = state.y <= FIELD_MID_Y ? 1 : -1;
        return { x: restartAttackDir(state.teamId) * 0.72, y: inward * 0.70, explicit: false };
    }
    if (state.type === 'CORNER') {
        const goalX = state.x <= FIELD_MID_X ? FIELD_LEFT : FIELD_RIGHT;
        const intoField = goalX === FIELD_LEFT ? 1 : -1;
        const dx = goalX + intoField * 360 - state.x;
        const dy = FIELD_MID_Y - state.y;
        const len = Math.hypot(dx, dy) || 1;
        return { x: dx / len, y: dy / len, explicit: false };
    }
    return { x: restartAttackDir(state.teamId), y: state.y <= FIELD_MID_Y ? 0.28 : -0.28, explicit: false };
}

function chooseRestartReceiver(state, aim, strong) {
    const mates = allPlayers.filter(p =>
        p.teamId === state.teamId && p !== state.taker && !p.isSentOff &&
        (state.type === 'GOAL_KICK' || p.role !== 'GK'));
    let best = null, bestScore = -Infinity;
    mates.forEach(p => {
        const dx = p.x - state.x, dy = p.y - state.y;
        const dist = Math.hypot(dx, dy) || 1;
        const dot = (dx / dist) * aim.x + (dy / dist) * aim.y;
        let nearestOpp = Infinity;
        allPlayers.forEach(o => {
            if (o.teamId !== state.teamId && !o.isSentOff) {
                nearestOpp = Math.min(nearestOpp, Math.hypot(o.x - p.x, o.y - p.y));
            }
        });
        let score = dot * (aim.explicit ? 620 : 360) + Math.min(nearestOpp, 260) * 0.55;
        if (state.type === 'THROW_IN') score -= Math.abs(dist - (strong ? 430 : 255)) * 0.72;
        if (state.type === 'GOAL_KICK') {
            const forward = (p.x - state.x) * restartAttackDir(state.teamId);
            score += forward * (strong ? 0.34 : 0.10) - Math.abs(dist - (strong ? 980 : 560)) * 0.28;
            if (p.role === 'FWD') score += strong ? 150 : 35;
        }
        if (state.type === 'CORNER') {
            const goalX = state.x <= FIELD_MID_X ? FIELD_LEFT : FIELD_RIGHT;
            const inBox = Math.abs(p.x - goalX) < PENALTY_BOX_DEPTH + 90 &&
                Math.abs(p.y - FIELD_MID_Y) < PENALTY_BOX_HALF_H;
            score += inBox ? 330 : -220;
            if (p.role === 'FWD') score += 120;
            score -= Math.abs(Math.abs(p.x - goalX) - 360) * 0.22;
        }
        if (score > bestScore) { bestScore = score; best = p; }
    });
    return best;
}

function executeRestart(state, strong) {
    const aim = restartAimVector(state);
    const receiver = chooseRestartReceiver(state, aim, strong);
    let tx, ty, power, loft;

    if (state.type === 'CORNER') {
        const goalX = state.x <= FIELD_MID_X ? FIELD_LEFT : FIELD_RIGHT;
        const intoField = goalX === FIELD_LEFT ? 1 : -1;
        // S cruza mais fechado; D cruza mais forte e um pouco mais aberto.
        // As setas deslocam o alvo para primeira trave, meio da área ou segundo pau.
        tx = goalX + intoField * (strong ? 430 : 350) + aim.x * intoField * 90;
        ty = FIELD_MID_Y + aim.y * (strong ? 250 : 190) + (Math.random() * 70 - 35);
        ty = clamp(ty, FIELD_MID_Y - 330, FIELD_MID_Y + 330);
        const dist = Math.hypot(tx - state.x, ty - state.y);
        power = clamp(dist * 0.034, strong ? 23 : 20, strong ? 28 : 24);
        const flight = clamp(dist / (power * 0.88), 24, 46);
        loft = 0.5 * ball.gravity * flight + (strong ? 0.25 : 0.05);
    } else if (receiver) {
        const dist = Math.hypot(receiver.x - state.x, receiver.y - state.y);
        const lead = state.type === 'GOAL_KICK' && strong ? 150 : state.type === 'THROW_IN' ? 34 : 70;
        tx = receiver.x + restartAttackDir(state.teamId) * lead * 0.45;
        ty = receiver.y + (receiver.y <= FIELD_MID_Y ? 18 : -18);
        if (state.type === 'THROW_IN') {
            power = clamp(dist * 0.040, strong ? 15 : 10.5, strong ? 21 : 16);
            loft = strong ? 2.7 : 2.0;
        } else {
            power = clamp(dist * 0.034, strong ? 22 : 15, strong ? 29 : 21);
            const flight = clamp(dist / (power * 0.88), 20, 52);
            loft = strong ? 0.5 * ball.gravity * flight * 0.82 : 2.2;
        }
    } else {
        tx = state.x + aim.x * 520;
        ty = state.y + aim.y * 520;
        power = strong ? 22 : 15;
        loft = strong ? 4.0 : 2.0;
    }

    const dx = tx - state.x, dy = ty - state.y;
    const dist = Math.hypot(dx, dy) || 1;
    ball.owner = null;
    ball.intendedReceiver = receiver || null;
    ball.gkHands = false;
    ball.shotInfo = null;
    ball.x = state.x; ball.y = state.y; ball.z = 0;
    ball.vx = dx / dist * power;
    ball.vy = dy / dist * power;
    ball.vz = loft;
    ball.isSupercharged = !!strong && state.type !== 'THROW_IN';
    noteBallTouch(state.taker, 'restart');
    globalPossession = state.teamId;
    if (typeof pendingOffside !== 'undefined') pendingOffside = null;

    state.taker.poseKind = state.type === 'THROW_IN' ? 'pass' : 'shoot';
    state.taker.poseTimer = 24; state.taker.poseDuration = 24;
    state.taker.facingX = dx / dist;
    state.taker.facingY = dy / dist;
    state.taker.kickCooldown = 26;
    state.taker.decisionCooldown = 24;
    allPlayers.forEach(p => {
        if (p !== state.taker) p.kickCooldown = Math.max(p.kickCooldown, 10);
    });
    if (typeof audioManager !== 'undefined' && audioManager.playEffect) {
        audioManager.playEffect(state.type === 'THROW_IN' ? 'pass' : 'kick', strong ? 0.95 : 0.65);
    }
    restartState = null;
    return true;
}

function moveRestartPlayers(state) {
    const takerTarget = state.type === 'THROW_IN'
        ? { x: state.x, y: state.y + (state.y <= FIELD_MID_Y ? -24 : 24) }
        : state.type === 'CORNER'
            ? { x: state.x + (state.x <= FIELD_MID_X ? -18 : 18), y: state.y + (state.y <= FIELD_MID_Y ? -18 : 18) }
            : { x: state.x - restartAttackDir(state.teamId) * 34, y: state.y };

    allPlayers.forEach(p => {
        if (p.isSentOff) return;
        const target = p === state.taker ? takerTarget : state.targets.get(p);
        if (!target) return;
        const dx = target.x - p.x, dy = target.y - p.y;
        const dist = Math.hypot(dx, dy);
        const speed = p === state.taker ? 7.0 : 4.15;
        if (dist > 4) {
            const stepLen = Math.min(speed, dist);
            p.vx = dx / dist * stepLen;
            p.vy = dy / dist * stepLen;
            p.x += p.vx; p.y += p.vy;
            p.facingX = dx / dist; p.facingY = dy / dist;
            p.moving = true;
            p.animPhase += stepLen * 0.11;
        } else {
            p.x = target.x; p.y = target.y;
            p.vx = 0; p.vy = 0; p.moving = false;
            const lookX = state.x - p.x, lookY = state.y - p.y;
            const look = Math.hypot(lookX, lookY) || 1;
            if (p !== state.taker) { p.facingX = lookX / look; p.facingY = lookY / look; }
        }
        // Só o cobrador pode ficar encostado/fora da linha; os demais voltam
        // para dentro do campo e não ficam presos no entorno.
        if (p !== state.taker) {
            p.x = clamp(p.x, FIELD_LEFT + 8, FIELD_RIGHT - 8);
            p.y = clamp(p.y, FIELD_TOP + 8, FIELD_BOTTOM - 8);
        }
    });

    const aim = restartAimVector(state);
    state.taker.facingX = aim.x;
    state.taker.facingY = aim.y;
    ball.x = state.x; ball.y = state.y; ball.z = 0;
    ball.vx = 0; ball.vy = 0; ball.vz = 0;
}

function updateRestart() {
    const state = restartState;
    if (!state) return false;
    if (matchState !== 'PLAYING' || isGoalScored) {
        restartState = null;
        return false;
    }

    moveRestartPlayers(state);
    if (typeof updateReferee === 'function') updateReferee();

    if (state.phase === 'SETUP') {
        state.setupFrames++;
        const takerDist = Math.hypot(state.taker.x - state.x, state.taker.y - state.y);
        if (--state.timer <= 0 && (takerDist <= 42 || state.setupFrames > 175)) {
            state.phase = 'READY';
            state.readyTimer = 42 + Math.floor(Math.random() * 28);
            state.humanWait = 0;
            state.prevS = typeof keys !== 'undefined' && !!keys.s;
            state.prevD = typeof keys !== 'undefined' && !!keys.d;
            referee.whistle = Math.max(referee.whistle || 0, 34);
            if (state.teamId === 1 && typeof isHumanPlaying === 'function' && isHumanPlaying()) {
                activePlayer = state.taker;
                matchMessage = state.type === 'THROW_IN'
                    ? 'LATERAL: SETAS MIRAM · S COBRA · D COBRA LONGE'
                    : state.type === 'CORNER'
                        ? 'ESCANTEIO: SETAS MIRAM · S CRUZA · D CRUZA FORTE'
                        : 'TIRO DE META: SETAS MIRAM · S TOCA · D LANÇA LONGE';
                messageTimer = Math.max(messageTimer, 150);
            }
        }
        return true;
    }

    const humanTurn = state.teamId === 1 && typeof isHumanPlaying === 'function' && isHumanPlaying();
    if (humanTurn) {
        activePlayer = state.taker;
        const sDown = typeof keys !== 'undefined' && !!keys.s;
        const dDown = typeof keys !== 'undefined' && !!keys.d;
        const pressedS = sDown && !state.prevS;
        const pressedD = dDown && !state.prevD;
        state.prevS = sDown;
        state.prevD = dDown;
        state.humanWait++;
        if (pressedS) return executeRestart(state, false), true;
        if (pressedD) return executeRestart(state, true), true;
        // Anti soft-lock: depois de ~10 s sem cobrar, a CPU executa.
        if (state.humanWait > 600) return executeRestart(state, state.type !== 'THROW_IN'), true;
        return true;
    }

    if (--state.readyTimer <= 0) {
        const strong = state.type === 'CORNER' ? Math.random() < 0.42
            : state.type === 'GOAL_KICK' ? Math.random() < 0.58
            : Math.random() < 0.22;
        executeRestart(state, strong);
    }
    return true;
}

function drawRestartOverlay() {
    const state = restartState;
    if (!state) return;
    const aim = restartAimVector(state);
    const from = worldToScreen(state.x, state.y);
    const to = worldToScreen(state.x + aim.x * 230, state.y + aim.y * 230);
    ctx.save();
    ctx.strokeStyle = 'rgba(255,234,0,0.95)';
    ctx.fillStyle = 'rgba(255,234,0,0.95)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.ellipse(from.x, from.y + 5, 22, 9, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([8, 7]);
    ctx.beginPath(); ctx.moveTo(from.x, from.y); ctx.lineTo(to.x, to.y); ctx.stroke();
    ctx.setLineDash([]);
    const ang = Math.atan2(to.y - from.y, to.x - from.x);
    ctx.beginPath();
    ctx.moveTo(to.x, to.y);
    ctx.lineTo(to.x - Math.cos(ang - 0.45) * 16, to.y - Math.sin(ang - 0.45) * 16);
    ctx.lineTo(to.x - Math.cos(ang + 0.45) * 16, to.y - Math.sin(ang + 0.45) * 16);
    ctx.closePath(); ctx.fill();
    ctx.restore();
}


function restartCameraTarget(state) {
    if (!state) return { x: ball.x, y: ball.y };
    // Enquadra um pouco para dentro do campo: o cobrador não fica escondido
    // atrás da faixa de mensagem nem colado na arquibancada.
    const towardCenterX = state.x <= FIELD_MID_X ? 1 : -1;
    const towardCenterY = state.y <= FIELD_MID_Y ? 1 : -1;
    const pullX = state.type === 'CORNER' ? 300 : state.type === 'GOAL_KICK' ? 180 : 90;
    const pullY = state.type === 'CORNER' ? 300 : state.type === 'THROW_IN' ? 230 : 90;
    return {
        x: clamp(state.x + towardCenterX * pullX, FIELD_LEFT + 120, FIELD_RIGHT - 120),
        y: clamp(state.y + towardCenterY * pullY, FIELD_TOP + 120, FIELD_BOTTOM - 120)
    };
}
