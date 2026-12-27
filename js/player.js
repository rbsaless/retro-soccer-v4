// ======================================================
// CLASSE JOGADOR
// ======================================================
// ======================================================
// JOGADOR
// ======================================================
// A velocidade base do jogador vem sobretudo do PAC (pace/velocidade) do seu
// atributo individual, com o overall geral entrando como um ajuste secundário.
function speedFromAttrs(attrs, overall) {
    const pac = (attrs && attrs.PAC != null) ? attrs.PAC : (overall || 78);
    const ovr = overall || 78;
    return clamp(58 + pac * 0.34 + ovr * 0.08 + (Math.random() * 6 - 3), 50, 99);
}

// ======================================================
// UTILITY AI — decisão de ataque do bot (segurar / chutar / passar)
// ======================================================
// Antes, essa decisão era um if/else fixo em cascata: "se ainda dá pra segurar
// a bola, segura; senão chuta OU passa, nessa ordem de prioridade fixa". Aqui,
// em vez disso, cada ação possível (SEGURAR, CHUTAR, PASSAR, CHUTÃO) recebe uma
// nota de utilidade calculada com o contexto real da jogada (distância do gol,
// marcação em cima, abertura do companheiro, atributos do jogador, dificuldade),
// e a ação com maior nota é a escolhida. Isso deixa as ações competindo entre
// si a cada instante, em vez de o bot seguir sempre a mesma ordem de decisão.
function mateDistToGoalCross(mate, enemyGoalX) { return Math.abs(enemyGoalX - mate.x); }
function evaluateAttackOptions(player, nearestOppDist) {
    const enemyGoalX = (player.teamId === teamDefendingLeft) ? FIELD_RIGHT : FIELD_LEFT;
    const distToGoal = Math.abs(enemyGoalX - player.x);

    const diff = cpuDifficultyFor(player);
    const diffShot = diff.shotChance;
    const tac = tacticsForPlayer(player); // tática do time (estilo+mentalidade+ajustes)
    const oppTac = (typeof effectiveTactics === 'function')
        ? effectiveTactics(player.teamId === 1 ? 2 : 1)
        : { press: 50, line: 50, lineN: 0 };
    const ownProgress = (player.x - FIELD_MID_X) * player.attackDir;
    const ownHalf = ownProgress < 0;
    const ownThird = ownProgress < -FIELD_W / 6;
    // Saída antipressão: quando o adversário sufoca alto, segurar a bola no
    // próprio campo deixa de ser coragem e vira armadilha. A resposta certa
    // passa a ser tocar de primeira, reciclar, virar o jogo ou procurar o
    // atacante de referência nas costas da linha alta.
    const antiPress = oppTac.press >= 72 && ownHalf;

    if (nearestOppDist == null) {
        nearestOppDist = Infinity;
        allPlayers.forEach(o => { if (o.teamId !== player.teamId) nearestOppDist = Math.min(nearestOppDist, Math.hypot(player.x - o.x, player.y - o.y)); });
    }
    const pressTrap = antiPress
        ? clamp((oppTac.press - 65) / 35, 0, 1) *
          clamp((115 - nearestOppDist) / 85, 0, 1)
        : 0;
    // Depois que a primeira pressão é quebrada, a jogada não pode morrer
    // com o atacante isolado na ponta: ele corta para dentro, o segundo
    // corredor ataca o meio e o passe para trás perde valor.
    const transitionAttack = oppTac.press >= 72 && ownProgress > -90 &&
        (tac.style === 'CONTRA' || tac.counterActive || ownProgress > 260);

    const chu = (player.attrs && player.attrs.CHU) || 60;
    const pas = (player.attrs && player.attrs.PAS) || 60;
    const dri = (player.attrs && player.attrs.DRI) || 55;

    const options = [];

    // ---- SEGURAR: continuar carregando a bola em vez de decidir agora ----
    // Caminho até o gol livre? É o que decide entre chutar de longe e
    // entrar com a bola: com a pista aberta, carregar vale mais que o
    // chute de fora; com a área povoada, o chute de longe ganha sentido.
    let goalLaneClearance = Infinity;
    {
        const segDx = enemyGoalX - player.x, segDy = FIELD_MID_Y - player.y;
        const segLen2 = segDx * segDx + segDy * segDy || 1;
        allPlayers.forEach(o => {
            if (o.teamId === player.teamId) return;
            const t = clamp(((o.x - player.x) * segDx + (o.y - player.y) * segDy) / segLen2, 0, 1);
            const px = player.x + segDx * t, py = player.y + segDy * t;
            goalLaneClearance = Math.min(goalLaneClearance, Math.hypot(o.x - px, o.y - py));
        });
    }
    const laneOpen = goalLaneClearance > 75;
    const closeToGoal = distToGoal < 130;
    const tightSpace = clamp(30 - dri * 0.12, 14, 30);
    if (player.dribbleTimer > 0 && (!closeToGoal || (laneOpen && nearestOppDist > 65 && distToGoal > 85))) {
        // Mais espaço livre e mais DRI = mais vontade de segurar; perto do gol,
        // segurar vale cada vez menos (é hora de decidir a jogada).
        // Segurar é a ação padrão enquanto há espaço: o time precisa de tempo
        // pra subir junto e oferecer opção. Só perde força sob pressão real
        // (marcador colado) ou já perto do gol, onde é hora de decidir.
        let holdScore = 0.72 + clamp(nearestOppDist - 70, -70, 180) * 0.0016 + dri * 0.002;
        // Tática: posse/ritmo baixo segura e toca curto; ritmo alto e
        // contra-ataque soltam a bola rápido pra frente.
        holdScore += (tac.style === 'POSSE' ? 0.16 : 0) - tac.tempoN * 0.14
            - (tac.style === 'CONTRA' && tac.counterActive ? 0.30 : 0)
            - (tac.style === 'RETRANCA' ? 0.10 : 0);
        if (laneOpen && distToGoal < 460) holdScore += 0.22; // pista livre: entra com a bola
        if (nearestOppDist < tightSpace + 25) holdScore -= 0.38;
        if (antiPress) holdScore -= 0.16 + pressTrap * 0.42 + (ownThird ? 0.10 : 0);
        if (transitionAttack && laneOpen && nearestOppDist > 130) holdScore += 0.24;
        if (transitionAttack && nearestOppDist < 115) holdScore -= 0.34;
        if (transitionAttack && distToGoal < 700) holdScore -= 0.30;
        holdScore -= (300 - Math.min(distToGoal, 300)) * 0.0002;
        options.push({ type: 'HOLD', score: holdScore + (Math.random() * 2 - 1) * diff.decisionNoise });
    }

    // ---- CHUTAR: finalizar a jogada com um chute a gol ----
    const shootRange = (chu >= 78 ? 540 : 450) + (transitionAttack ? 330 : 0); // campo maior: quem tem chute forte arrisca de longe
    if (distToGoal < shootRange) {
        const roleBonus = player.role === 'FWD' ? 0.35 : 0;
        const rangeFactor = clamp(1 - distToGoal / shootRange, 0, 1); // quanto mais perto, melhor a nota
        // Ângulo importa: da ponta, sem ângulo, chutar vale bem menos que
        // cruzar/tocar pra quem chega de frente pro gol.
        const centrality = 1 - Math.min(1, Math.abs(player.y - FIELD_MID_Y) / 650);
        let shootScore = (0.15 + roleBonus + rangeFactor * 0.45 + chu * 0.003) * (0.5 + 0.5 * centrality) * diffShot;
        shootScore += tac.m * 0.045 + tac.tempoN * 0.03
            - (tac.style === 'PONTAS' && centrality < 0.45 ? 0.16 : 0); // pontas: cruza, não chuta sem ângulo
        if (distToGoal > 390 && laneOpen && nearestOppDist > 90 && !transitionAttack) shootScore -= 0.20; // dá pra chegar mais perto
        if (!laneOpen && distToGoal > 280 && chu >= 75) shootScore += 0.12; // área povoada: chute de fora
        if (distToGoal > 620 && chu < 82) shootScore -= 0.22; // bomba de muito longe é exceção, não padrão
        if (transitionAttack && centrality > 0.42) shootScore += 0.52;
        if (transitionAttack && nearestOppDist < 140 && distToGoal < 700) shootScore += 0.28;
        options.push({
            type: 'SHOOT', score: shootScore + (Math.random() * 2 - 1) * diff.decisionNoise,
            build: () => {
                // Nova curva: perto, coloca no canto; de longe ou sob pressão,
                // bate mais forte e mais alto. CHU alto busca o ângulo; CHU
                // baixo e excesso de força espalham para fora/por cima.
                const pressure = clamp((105 - nearestOppDist) / 105, 0, 1);
                const far = clamp((distToGoal - 300) / 520, 0, 1);
                const powerShot = clamp(0.28 + far * 0.48 + pressure * 0.22 + (chu - 70) * 0.004, 0.18, 1);
                const placement = 52 + clamp((chu - 45) / 54, 0, 1) * 38 + powerShot * 8;
                const side = player.y < FIELD_MID_Y ? 1 : player.y > FIELD_MID_Y ? -1 : (Math.random() < 0.5 ? -1 : 1);
                const cornerY = FIELD_MID_Y + side * Math.min(GOAL_HALF + 18, placement);
                const ang = Math.atan2(cornerY - player.y, enemyGoalX - player.x);
                const err = ((100 - chu) * 0.0030 + distToGoal * 0.00020 +
                    pressure * 0.026 + Math.pow(powerShot, 2) * 0.030) * diff.shotErrorMod;
                const finalAng = ang + (Math.random() * 2 - 1) * err;
                const power = clamp(14 + chu * 0.050 + powerShot * (5.2 + chu * 0.028), 15.5, 27.5);
                // A CPU decide sozinha: rasteiro ou elevado pelo contexto.
                // Perto: colocado baixo. Longe: bomba rasteira ou elevada
                // coerente. Goleiro adiantado/deslocado: busca o alto.
                // O angulo de saida e gerado direto (sem conta de altura-alvo
                // que criava um lob com apice acima do travessao).
                const oppGk = allPlayers.find(p => p.teamId !== player.teamId && p.role === 'GK' && !p.isSentOff);
                const gkAdvanced = oppGk ? clamp((Math.abs(enemyGoalX - oppGk.x) - 60) / 260, 0, 1) : 0;
                const gkOffLine = oppGk ? clamp(Math.abs(oppGk.y - FIELD_MID_Y) / 130, 0, 1) : 0;
                let lowChance = distToGoal < 320 ? 0.62 : 0.48;
                lowChance += (chu < 68 ? 0.12 : 0) - gkAdvanced * 0.30 - gkOffLine * 0.10;
                lowChance = clamp(lowChance, 0.15, 0.85);
                const lowShot = Math.random() < lowChance;
                const errVz = (Math.random() * 2 - 1) * (0.10 + (100 - chu) * 0.009 +
                    pressure * 0.50 + Math.pow(powerShot, 2) * 0.70);
                let loft;
                if (lowShot) {
                    loft = Math.max(0, power * Math.tan((0.6 + Math.random() * 1.6) * Math.PI / 180) +
                        Math.abs(errVz) * 0.35);
                } else {
                    const launchDeg = 4.5 + far * 4.5 + clamp((chu - 65) / 35, 0, 1) * 2.0 +
                        gkAdvanced * 2.5;
                    loft = Math.max(0.4, power * Math.tan(launchDeg * Math.PI / 180) + errVz);
                }
                const flight = clamp(distToGoal / Math.max(8, power * 0.97), 5, 60);
                const targetZ = Math.max(0, loft * flight - 0.5 * ball.gravity * flight * flight);
                return {
                    tx: player.x + Math.cos(finalAng) * distToGoal,
                    ty: player.y + Math.sin(finalAng) * distToGoal,
                    power, loft,
                    shot: { charge: powerShot, targetY: cornerY, targetZ, quality: chu, lowShot }
                };
            }
        });
    }

    // ---- PASSAR: procura o companheiro mais bem posicionado pra receber ----
    let bestMate = null, bestMateScore = -Infinity;
    allPlayers.forEach(p => {
        const canUseGkOutlet = antiPress && ownThird && player.role !== 'GK';
        if (p.teamId === player.teamId && p !== player && (p.role !== 'GK' || canUseGkOutlet)) {
            const dist = Math.hypot(p.x - player.x, p.y - player.y);
            if (dist > (antiPress ? 1120 : (transitionAttack ? 930 : 520))) return;
            const forward = (p.x - player.x) * player.attackDir;
            let nearestOpp = Infinity;
            allPlayers.forEach(o => { if (o.teamId !== player.teamId) nearestOpp = Math.min(nearestOpp, Math.hypot(o.x - p.x, o.y - p.y)); });
            const openness = Math.min(220, nearestOpp);
            // Linha de passe: distância do adversário mais próximo do segmento
            // portador -> companheiro. Passe com marcador no meio do caminho
            // é interceptação quase certa, então a nota despenca.
            let laneClearance = Infinity;
            const segDx = p.x - player.x, segDy = p.y - player.y;
            const segLen2 = segDx * segDx + segDy * segDy || 1;
            allPlayers.forEach(o => {
                if (o.teamId === player.teamId) return;
                const t = clamp(((o.x - player.x) * segDx + (o.y - player.y) * segDy) / segLen2, 0, 1);
                const px = player.x + segDx * t, py = player.y + segDy * t;
                laneClearance = Math.min(laneClearance, Math.hypot(o.x - px, o.y - py));
            });
            // Ritmo baixo: passe curto e seguro vale mais; ritmo alto:
            // passe pra frente/direto vale mais, mesmo mais longo.
            const longOutlet = antiPress && forward > 300;
            let mateScore = forward * (0.75 + tac.tempoN * 1.5) + openness * (0.35 - tac.tempoN * 0.08)
                - dist * (longOutlet ? 0.055 : (0.20 - tac.tempoN * 0.14))
                + Math.min(160, laneClearance) * (0.5 - tac.tempoN * 0.15);
            if (antiPress) {
                // Reciclar para goleiro/zagueiro/volante livre, virar para o
                // lado aberto e achar o atacante nas costas da linha são as
                // três saídas que quebram um sufoco bem montado.
                if (forward > -410 && forward < 85 && openness > 95 && laneClearance > 54) {
                    mateScore += 230 + pressTrap * 170;
                }
                if (Math.abs(p.y - player.y) > 410 && openness > 125 && laneClearance > 48) {
                    mateScore += 210 + pressTrap * 130;
                }
                if (longOutlet && openness > 70 && (p.role === 'FWD' || Math.abs(p.y - FIELD_MID_Y) > 450)) {
                    mateScore += 300 + pressTrap * 180 + Math.max(0, oppTac.line - 65) * 5;
                }
                if (p.role === 'GK' && laneClearance > 55) mateScore += 260 + pressTrap * 140;
            }
            if (transitionAttack) {
                if (forward > 135 && Math.abs(p.y - FIELD_MID_Y) < 470 && openness > 72) mateScore += 300;
                if (forward < -70) mateScore -= 240;
            }
            if (tac.style === 'POSSE' && dist < 370) mateScore += 240; // toque curto, recicla a posse
            if (!antiPress && tac.tempo < 45 && dist > 410) mateScore -= (dist - 410) * 1.15; // ritmo baixo não rifa passe longo
            if (tac.style === 'CONTRA' && forward > 120) mateScore += tac.counterActive ? 220 : 110;
            if (tac.style === 'PONTAS' && Math.abs(p.y - FIELD_MID_Y) > 540) mateScore += 150; // abre nas pontas
            if (tac.style === 'PONTAS' && Math.abs(player.y - FIELD_MID_Y) > 540 &&
                Math.abs(p.y - FIELD_MID_Y) < 330 && mateDistToGoalCross(p, enemyGoalX) < 650) mateScore += 170; // cruzamento pra área
            if (laneClearance < 50) mateScore -= 280;
            if (forward < -60 && !antiPress) mateScore += forward * 0.8; // recuar só em último caso
            if (antiPress && forward < -380) mateScore += (forward + 380) * 0.55;
            // Objetividade: passe que coloca o companheiro no terço final ou
            // nas costas da defesa vale mais; virada de jogo pro lado livre
            // também, quando o lado da bola está congestionado.
            const mateDistToGoal = Math.abs(enemyGoalX - p.x);
            const directBonus = 0.35 + tac.tempo / 100 * 1.1; // ritmo baixo não força a enfiada
            if (mateDistToGoal < FIELD_W / 3 && forward > 40) mateScore += 130 * directBonus;
            if (forward > 185 && openness > 125) mateScore += 110 * directBonus; // bola enfiada no espaço
            if (Math.abs(p.y - player.y) > 410 && openness > 145) mateScore += 70; // virada de jogo
            // Impedimento: companheiro à frente da linha no momento do passe
            // perde muita nota; lance milimétrico também é evitado.
            if (typeof evaluateOffsidePosition === 'function') {
                const off = evaluateOffsidePosition(player, p, allPlayers, ball.x);
                if (off.offside && !off.marginal) mateScore -= 680;
                else if (off.offside) mateScore -= 280;
                else if (off.marginal) mateScore -= 70;
            }
            mateScore += (Math.random() * 2 - 1) * diff.decisionNoise * 260;
            if (mateScore > bestMateScore) { bestMateScore = mateScore; bestMate = p; }
        }
    });
    if (bestMate) {
        let passScore = 0.25 + clamp(bestMateScore / 400, -0.3, 0.75) + pas * 0.002
            + (tac.style === 'POSSE' ? 0.14 : 0) + tac.tempoN * 0.05
            + (tac.style === 'CONTRA' && tac.counterActive ? 0.16 : 0)
            + (antiPress ? 0.14 + pressTrap * 0.28 : 0);
        // Tocar a bola é a regra, mas sem forçar: se a melhor opção está
        // longe demais e não há pressão, espera o apoio encurtar.
        const bestMateDist = Math.hypot(bestMate.x - player.x, bestMate.y - player.y);
        if (!antiPress && bestMateDist > 385 && nearestOppDist > 95) passScore -= 0.22;
        if (transitionAttack && (bestMate.x - player.x) * player.attackDir < -70) passScore -= 0.24;
        if (transitionAttack && (bestMate.x - player.x) * player.attackDir > 90) passScore += 0.24;
        if (transitionAttack && nearestOppDist < 115) passScore += 0.16;
        if (nearestOppDist < 60) passScore += 0.18; // sob pressão, toca rápido
        options.push({
            type: 'PASS', score: passScore + (Math.random() * 2 - 1) * diff.decisionNoise,
            build: () => {
                // Força proporcional à distância e antecipação do movimento de
                // quem recebe: passe curto sai macio, passe longo chega firme.
                let d = Math.hypot(bestMate.x - player.x, bestMate.y - player.y);
                const power = clamp(d * 0.042 * (1 + tac.tempoN * 0.22), 7.5, antiPress || transitionAttack ? 25 : 20);
                const lead = clamp(d / power, 6, antiPress || transitionAttack ? 38 : 26) * (0.35 + diff.anticipation * 0.65);
                let tx = bestMate.x + bestMate.vx * lead, ty = bestMate.y + bestMate.vy * lead;
                if (transitionAttack && (bestMate.x - player.x) * player.attackDir > 90) {
                    // Enfiada no espaço: a bola vai à frente do corredor,
                    // não no pé dele com o marcador já recuperado.
                    tx += player.attackDir * 235;
                    ty = lerp(ty, FIELD_MID_Y, 0.30);
                    d = Math.hypot(tx - player.x, ty - player.y);
                }
                // Erro de passe: PAS baixo e marcador colado espalham a bola.
                // Quem tem PAS alto consegue o toque de primeira sob sufoco.
                const pressureError = nearestOppDist < 60
                    ? (antiPress && pas >= 76 ? 1.12 : 1.6)
                    : 1;
                const passErr = (100 - pas) * 0.0015 * pressureError * diff.passErrorMod;
                const ang = Math.atan2(ty - player.y, tx - player.x) + (Math.random() * 2 - 1) * passErr;
                tx = player.x + Math.cos(ang) * d; ty = player.y + Math.sin(ang) * d;
                const loft = (antiPress || transitionAttack) && d > 640 ? 4.0 :
                    ((antiPress || transitionAttack) && d > 420 ? 2.8 : 1.4);
                return { tx, ty, power, loft, mate: bestMate };
            }
        });
    }

    // ---- CHUTÃO / BOLA LONGA: última opção, ou saída contra sufoco ----
    const safeShortExit = bestMate && bestMateScore > 300;
    options.push({
        type: 'CLEAR',
        // Retranca/mentalidade defensiva no próprio campo: chutão pra frente.
        // Contra pressão alta, a bola longa vira resposta tática quando não
        // existe saída curta segura; se existe, ela continua sendo o plano B.
        score: 0.05 + (ownThird ? 0.10 : 0) + (tac.style === 'RETRANCA' ? 0.30 : 0)
            - tac.m * 0.06 + (tac.lineN < -0.4 && ownThird ? 0.12 : 0)
            + (antiPress ? 0.20 + pressTrap * 0.42 + Math.max(0, oppTac.line - 68) * 0.006 : 0)
            - (antiPress && safeShortExit ? 0.24 : 0),
        build: () => {
            // Mira o atacante/ponta rápido e livre, no canal atrás da linha.
            let outlet = null, outletScore = -Infinity;
            allPlayers.forEach(p => {
                if (p.teamId === player.teamId && p !== player && p.role !== 'GK') {
                    let nearestOpp = Infinity;
                    allPlayers.forEach(o => {
                        if (o.teamId !== player.teamId) {
                            nearestOpp = Math.min(nearestOpp, Math.hypot(o.x - p.x, o.y - p.y));
                        }
                    });
                    const pac = (p.attrs && p.attrs.PAC) || 60;
                    const channel = Math.abs(p.y - FIELD_MID_Y);
                    let sc = (p.x - player.x) * player.attackDir
                        + pac * (antiPress ? 3.2 : 0.8)
                        + Math.min(220, nearestOpp) * (antiPress ? 0.75 : 0.1)
                        + (antiPress && channel > 410 ? 130 : -channel * 0.2)
                        + (p.role === 'FWD' ? 90 : 0);
                    if (typeof evaluateOffsidePosition === 'function') {
                        const off = evaluateOffsidePosition(player, p, allPlayers, ball.x);
                        if (off.offside) sc -= 950;
                    }
                    if (sc > outletScore) { outletScore = sc; outlet = p; }
                }
            });
            if (outlet && (antiPress || tac.style === 'RETRANCA' || tac.style === 'CONTRA')) {
                const side = outlet.y >= FIELD_MID_Y ? 1 : -1;
                const tx = clamp(outlet.x + player.attackDir * (antiPress ? 300 + Math.max(0, oppTac.lineN) * 160 : 150),
                    FIELD_LEFT + 35, FIELD_RIGHT - 35);
                const ty = clamp(lerp(outlet.y, FIELD_MID_Y + side * 620, antiPress ? 0.42 : 0),
                    FIELD_TOP + 45, FIELD_BOTTOM - 45);
                const d = Math.hypot(tx - player.x, ty - player.y);
                return {
                    tx, ty,
                    power: clamp(d * 0.031, antiPress ? 18 : 17, antiPress ? 26 : 20),
                    loft: antiPress ? 4.2 : 3.2,
                    mate: outlet
                };
            }
            return { tx: player.x + player.attackDir * 430, ty: player.y, power: 15, loft: 3.0 };
        }
    });

    // Features pro cérebro treinado por reforço (rl-brain.js) escolher a ação —
    // mesmo vetor usado no treino (rl-training/sim.js: extractFeatures), na
    // mesma ordem. Só é usado se window.RLBrain estiver carregado e ligado;
    // caso contrário chooseAttackOption() cai de volta no score escrito à mão.
    const mateDistForRL = bestMate ? Math.hypot(bestMate.x - player.x, bestMate.y - player.y) : 0;
    const myScore = player.teamId === 1 ? scoreMyTeam : scoreOppTeam;
    const oppScore = player.teamId === 1 ? scoreOppTeam : scoreMyTeam;
    options.rlFeatures = [
        clamp(distToGoal / FIELD_W, 0, 1),
        clamp(nearestOppDist / 400, 0, 1),
        clamp(player.dribbleTimer / 40, 0, 1),
        chu / 99,
        pas / 99,
        dri / 99,
        bestMate ? 1 : 0,
        bestMate ? clamp(bestMateScore / 400, -1, 1) : 0,
        bestMate ? clamp(mateDistForRL / 420, 0, 1) : 1,
        player.role === 'FWD' ? 1 : 0,
        clamp((myScore - oppScore) / 3, -1, 1)
    ];

    return options;
}

// Escolhe a ação entre as `options` disponíveis (SEGURAR/CHUTAR/PASSAR/CHUTÃO).
// Se o cérebro treinado por reforço (rl-brain.js) estiver carregado e ligado,
// usa ele; senão (ou se ele pedir uma ação que não está disponível nesse
// contexto) cai de volta no score fixo original (evaluateAttackOptions).
function chooseAttackOption(options) {
    if (window.RLBrain && window.RLBrain.enabled && window.RLBrain.ready && options.rlFeatures) {
        const mask = [
            options.some(o => o.type === 'HOLD'),
            options.some(o => o.type === 'SHOOT'),
            options.some(o => o.type === 'PASS'),
            options.some(o => o.type === 'CLEAR')
        ];
        const pickedType = window.RLBrain.pickActionType(options.rlFeatures, mask);
        const match = options.find(o => o.type === pickedType);
        if (match) return match;
    }
    return options.reduce((a, b) => (b.score > a.score ? b : a));
}

// Carrinhos da CPU: relógio do último por time + contadores p/ calibragem.
let cpuSlideTeamAt = { 1: null, 2: null };
let tackleStats = { cpuSlides: 0, cpuSuccess: 0, cpuFouls: 0, cards: 0 };

class Player {
    // squadPlayer: { name, number, pos, attrs: {PAS,PAC,CHU,DRI,DEF,FIS,GOL}, overall }
    // vem do elenco de 22 jogadores gerado em squad.js (generateSquadForTeam)
    constructor(shirt, shorts, sock, trim, teamId, role, px, py, squadPlayer, kitInfo) {
        this.baseX = fx(px); this.baseY = fy(py);
        this.x = this.baseX; this.y = this.baseY;
        this.vx = 0; this.vy = 0;
        this.shirt = shirt; this.shorts = shorts; this.sock = sock; this.trim = trim;
        // Padrão da camisa (listras/faixa/lisa) vindo dos dados do time;
        // goleiro sempre camisa lisa de manga comprida com luvas.
        this.kitPattern = role === 'GK' ? 'solid' : ((kitInfo && kitInfo.pattern) || 'solid');
        this.shirt2 = (kitInfo && kitInfo.shirt2) || trim;
        this.poseKind = null; this.poseTimer = 0; this.poseDuration = 0; // pose visual temporária (passe/carrinho/queda)
        this.teamId = teamId; this.role = role;
        this.number = squadPlayer.number;
        this.pname = squadPlayer.name;
        this.pos = squadPlayer.pos;
        this.attrs = squadPlayer.attrs;
        this.overall = squadPlayer.overall;
        this.stamina = 100; // 0-100, cai ao longo da partida conforme o FIS do jogador
        this.lineupX = 0; this.lineupY = 0;
        this.isActive = false;
        this.stats = { speed: speedFromAttrs(this.attrs, this.overall) };
        this.facingX = (teamId === teamDefendingLeft) ? 1 : -1; this.facingY = 0;
        this.sprintTrail = [];
        this.isChargingShoot = false; this.chargeAmount = 0;
        this.shootKeyWasDown = false; this.passKeyWasDown = false; this.launchKeyWasDown = false; this.tackleKeyWasDown = false;
        this.kickCooldown = 0; this.slideCooldown = 0;
        this.attackDir = (teamId === teamDefendingLeft) ? 1 : -1;
        this.cardState = { yellow: 0, red: false };
        this.isSentOff = false;
        this.isChargingLongPass = false;
        this.animPhase = Math.random() * 10;
        this.moving = false;
        this.celebSlot = null;
        this.dribbleTimer = 0;
        this.makingRun = false;
        this.decisionCooldown = 0;
        this.recoveryTimer = 0; // recomposição após perder a bola adiantado
        this.runTimer = 0;
        this.runTargetX = 0; this.runTargetY = 0;

        // Pequena variação de tom de pele/cabelo por jogador (determinística pelo
        // número + time, pra cada um manter sempre a mesma aparência) — deixa o
        // elenco visualmente mais variado no estilo voxel, em vez de todo mundo
        // com a mesma cor de pele/cabelo.
        const SKIN_TONES = ['#e0a97a', '#c88958', '#8d5a3b', '#f2c9a0', '#6e4028'];
        const HAIR_COLORS = ['#3a2a1a', '#161311', '#5a3a20', '#1c1c1c', '#7a4a22'];
        const seed = (this.teamId * 97 + this.number * 13) % 100;
        this.skinTone = SKIN_TONES[seed % SKIN_TONES.length];
        this.hairColor = HAIR_COLORS[Math.floor(seed / 7) % HAIR_COLORS.length];
    }

    update(teamHasPossession) {
        if (this.poseTimer > 0) this.poseTimer--;
        if (this.slideCooldown > 0) this.slideCooldown--;
        if (this.recoveryTimer > 0) this.recoveryTimer--;
        if (matchState !== 'PLAYING' && matchState !== 'HALFTIME' && matchState !== 'FULLTIME') return;
        if (typeof restartState !== 'undefined' && restartState) return;

        if (isGoalScored) { this.updateCelebration(); return; }

        // Fadiga por esforço: não basta o relógio passar. Quem pressiona,
        // corre para recompor ou sprinta o tempo todo paga mais fôlego que
        // quem joga em bloco baixo. Antes todos caíam para o mesmo piso e a
        // pressão alta continuava igual no fim da partida.
        if (matchState === 'PLAYING' && this.role !== 'GK') {
            const fis = (this.attrs && this.attrs.FIS) || 60;
            const tacNow = tacticsForPlayer(this);
            const durationFactor = clamp(120 / Math.max(45, HALF_DURATION || 120), 0.4, 2.2);
            const effort = clamp(Math.hypot(this.vx, this.vy) / 2.88, 0, 1.45);
            const pressingEffort = !teamHasPossession && ball.owner &&
                ball.owner.teamId !== this.teamId &&
                Math.hypot(ball.x - this.x, ball.y - this.y) < 560
                ? clamp((tacNow.press - 55) / 45, 0, 1)
                : 0;
            const humanSprint = this.isActive && this.teamId === 1 &&
                typeof keys !== 'undefined' && keys.e && effort > 0.45;
            let drain = (105 - fis) * 0.000062;
            drain += Math.pow(Math.max(0, effort - 0.52), 1.35) * 0.0050;
            drain += pressingEffort * Math.max(0, effort - 0.45) * 0.0062;
            if (this.recoveryTimer > 0) drain += 0.0018;
            if (humanSprint) drain += 0.0040;
            if (effort < 0.36 && pressingEffort === 0) drain -= 0.00042; // respirar em bloco baixo
            this.stamina = clamp(this.stamina - drain * durationFactor, 42, 100);
        }

        let targetVx = 0, targetVy = 0;
        const staminaFactor = 0.70 + 0.30 * Math.pow(this.stamina / 100, 1.12);
        let moveSpeed = (this.stats.speed / 100) * 3.04 * staminaFactor; // campo maior, sem anular a proporção
        let isSprinting = false;
        const distToBall = Math.hypot(ball.x - this.x, ball.y - this.y);

        // Cabeceio: bola alta descendo perto do jogador vira cabeçada
        // (afasta no sentido do ataque), com a pose própria do pack.
        if (!ball.owner && this.role !== 'GK' && ball.z > 24 && ball.z < 54 &&
            ball.vz < 1.2 && distToBall < 34 && this.kickCooldown <= 0 &&
            (ball.intendedReceiver === this || ball.lastTouchTeam !== this.teamId)) {
            this.poseKind = 'header'; this.poseTimer = 16; this.poseDuration = 16;
            this.facingX = this.attackDir; this.facingY *= 0.4;
            const fl = Math.hypot(this.facingX, this.facingY) || 1;
            ball.vx = (this.facingX / fl) * 9.5;
            ball.vy = (this.facingY / fl) * 9.5 + (Math.random() * 2 - 1) * 2.5;
            ball.vz = 2.6; ball.intendedReceiver = null; ball.shotInfo = null;
            if (typeof noteBallTouch === 'function') noteBallTouch(this, 'header');
            globalPossession = this.teamId;
            this.kickCooldown = 30;
        }

        const captureRadius = ball.intendedReceiver === this ? 34 : (this.role === 'GK' ? 42 : 22);
        if (!ball.owner && ball.z < (this.role === 'GK' ? GOAL_CROSSBAR_Z + 2 : 34) && distToBall < captureRadius && this.kickCooldown <= 0) {
            const ballSpeed = Math.hypot(ball.vx, ball.vy);
            const shot = ball.shotInfo;
            const defendingShot = shot && shot.teamId !== this.teamId && ballSpeed > 10;
            if (defendingShot && this.role === 'GK') {
                // Defesa de verdade: colocação no ângulo, velocidade e altura
                // reduzem a chance; GOL e estar bem posicionado aumentam.
                // Pode agarrar, espalmar (inclusive para escanteio) ou não chegar.
                const gol = (this.attrs && this.attrs.GOL) || 60;
                const placement = clamp(Math.abs((shot.targetY || ball.y) - FIELD_MID_Y) / GOAL_HALF, 0, 1.25);
                const height = clamp((shot.targetZ || ball.z) / GOAL_CROSSBAR_Z, 0, 1.35);
                const angleQuality = clamp(placement * 0.62 + height * 0.48 - 0.28, 0, 1);
                const reach = clamp(1 - distToBall / (captureRadius + 18), 0, 1);
                let saveChance = 0.38 + gol * 0.0062 + reach * 0.24
                    - Math.max(0, ballSpeed - 17) * 0.020
                    - angleQuality * 0.34
                    - Math.max(0, ball.z - 24) * 0.006;
                saveChance = clamp(saveChance, 0.04, 0.94);
                if (angleQuality < 0.22 && ball.z < 18) { this.poseKind = 'gkReady'; this.poseTimer = 18; this.poseDuration = 18; }
                else { this.poseKind = 'gkDive'; this.poseTimer = 24; this.poseDuration = 24; }
                if (Math.random() < saveChance) {
                    const catchChance = clamp(0.72 - Math.max(0, ballSpeed - 16) * 0.035 -
                        angleQuality * 0.28 + (gol - 65) * 0.004, 0.08, 0.82);
                    if (Math.random() < catchChance) {
                        assignBallOwner(this);
                        if (typeof stadiumReaction === 'function') stadiumReaction('save', this.teamId);
                    } else {
                        const side = ball.y <= FIELD_MID_Y ? -1 : 1;
                        const parryPower = clamp(ballSpeed * (0.42 + Math.random() * 0.22), 7, 16);
                        ball.owner = null; ball.intendedReceiver = null; ball.shotInfo = null;
                        ball.vx = this.attackDir * parryPower * (0.45 + Math.random() * 0.35);
                        ball.vy = side * parryPower * (0.72 + Math.random() * 0.48);
                        ball.vz = 1.8 + Math.random() * 2.0;
                        ball.isSupercharged = false;
                        if (typeof noteBallTouch === 'function') noteBallTouch(this, 'save');
                        this.kickCooldown = 24;
                        if (typeof audioManager !== 'undefined') audioManager.playEffect('save', 0.85);
                        if (typeof stadiumReaction === 'function') stadiumReaction('save', this.teamId);
                    }
                } else {
                    // Não chegou: não captura por proximidade e a bola segue
                    // para o gol, trave ou saída.
                    this.kickCooldown = 20;
                }
            } else if (defendingShot && ballSpeed > 14 && ball.intendedReceiver !== this) {
                // Zagueiro no caminho pode bloquear/desviar; se falhar, a bola
                // passa. O desvio registra último toque e pode virar escanteio.
                const defSkill = (this.attrs && this.attrs.DEF) || 55;
                const blockChance = clamp(0.15 + defSkill * 0.0036 - Math.max(0, ballSpeed - 18) * 0.010, 0.07, 0.52);
                if (Math.random() < blockChance) {
                    const side = ball.y <= this.y ? -1 : 1;
                    ball.owner = null; ball.intendedReceiver = null; ball.shotInfo = null;
                    ball.vx = this.attackDir * (4 + Math.random() * 7);
                    ball.vy = side * (7 + Math.random() * 9);
                    ball.vz = 1.6 + Math.random() * 2.6;
                    ball.isSupercharged = false;
                    if (typeof noteBallTouch === 'function') noteBallTouch(this, 'block');
                    this.kickCooldown = 22;
                    this.poseKind = 'tackle'; this.poseTimer = 16; this.poseDuration = 16;
                } else {
                    this.kickCooldown = 36;
                }
            } else if (ball.z < 26 || ball.intendedReceiver === this) {
                assignBallOwner(this);
            }
        }
      
        if (ball.owner && ball.owner.teamId !== this.teamId && ball.owner.role !== 'GK' && this.kickCooldown <= 0) {
            const d = Math.hypot(ball.owner.x - this.x, ball.owner.y - this.y);
            if (d < 16 && ball.owner.kickCooldown <= 0) {
                // Duelo individual: DEF de quem marca vs DRI de quem carrega a bola
                // decide se o desarme sai (conforme pedido: "DRI do atacante vs DEF
                // do zagueiro decide se ele passa pelo marcador").
                const defSkill = (this.attrs && this.attrs.DEF) || 55;
                const driSkill = (ball.owner.attrs && ball.owner.attrs.DRI) || 55;
                const freshLegs = 0.68 + 0.32 * (this.stamina / 100);
                const behindCarrier = (this.x - ball.owner.x) * ball.owner.attackDir < -6;
                const paceGap = ((ball.owner.attrs && ball.owner.attrs.PAC) || 60) -
                    ((this.attrs && this.attrs.PAC) || 60);
                let tackleChance = (0.35 + (defSkill - driSkill) * 0.012) *
                    cpuDifficultyFor(this).tackleMod * freshLegs;
                if (behindCarrier) tackleChance *= 0.55;
                if (this.recoveryTimer > 0) tackleChance *= 0.62;
                tackleChance -= Math.max(0, paceGap) * 0.004;
                tackleChance = clamp(tackleChance, 0.04, 0.88);
                if (Math.random() < tackleChance) {
                    ball.owner.kickCooldown = 40; assignBallOwner(this);
                } else {
                    // Bote errado compromete: cansado, demora mais para voltar.
                    this.kickCooldown = Math.round(16 + (100 - this.stamina) * 0.22);
                }
            }
        }
        if (ball.owner === this) moveSpeed *= 0.85;

        const humanControlled = this.isActive && this.teamId === 1 && isHumanPlaying() && (this.role !== 'GK' || ball.owner === this);

        if (humanControlled) {
            isSprinting = keys.e;
            if (isSprinting) moveSpeed *= 1.5;
            let ix = 0, iy = 0;
            if (keys.ArrowUp) iy = -1;
            if (keys.ArrowDown) iy = 1;
            if (keys.ArrowLeft) ix = -1;
            if (keys.ArrowRight) ix = 1;
            if (ix !== 0 || iy !== 0) {
                // Em vez de virar instantaneamente para a direção do input (o que fazia
                // qualquer combinação de teclas virar direto pra diagonal), giramos o
                // "facing" do jogador aos poucos, como uma curva de direção suave.
                const len = Math.hypot(ix, iy);
                const inputAngle = Math.atan2(iy / len, ix / len);
                const curAngle = Math.atan2(this.facingY, this.facingX);
                let diff = inputAngle - curAngle;
                if (diff > Math.PI) diff -= Math.PI * 2;
                else if (diff < -Math.PI) diff += Math.PI * 2;

                const withBall = ball.owner === this;
                const maxTurnRate = isSprinting ? (withBall ? 0.04 : 0.05) : (withBall ? 0.055 : 0.07); // curva em arco, não ângulo seco
                const turnStep = clamp(diff, -maxTurnRate, maxTurnRate);
                const newAngle = curAngle + turnStep;

                this.facingX = Math.cos(newAngle); this.facingY = Math.sin(newAngle);
                targetVx = this.facingX * moveSpeed; targetVy = this.facingY * moveSpeed;
            }
            if (keys.d) {
                if (!this.shootKeyWasDown) this.lowShotCharged = false;
                this.isChargingShoot = true; this.chargeAmount = Math.min(42, this.chargeAmount + 1); this.shootKeyWasDown = true;
                if (keys.q) { // Q durante a carga = modificador rasteiro, nao mentalidade
                    this.lowShotCharged = true;
                    if (typeof cancelQMentality === 'function') cancelQMentality();
                }
            }
            else if (this.shootKeyWasDown) {
                this.tryToKickBall('shoot');
                this.isChargingShoot = false; this.chargeAmount = 0; this.shootKeyWasDown = false;
            }
            if (keys.a) {
                if (ball.owner === this) {
                    this.isChargingLongPass = true; this.chargeAmount = Math.min(30, this.chargeAmount + 1); this.launchKeyWasDown = true;
                } else if (!this.tackleKeyWasDown) {
                    this.tryTackle();
                    this.tackleKeyWasDown = true;
                }
            } else if (this.launchKeyWasDown) {
                this.tryToKickBall('launch');
                this.isChargingLongPass = false; this.chargeAmount = 0; this.launchKeyWasDown = false;
            } else if (this.tackleKeyWasDown) {
                this.tackleKeyWasDown = false;
            }
            if (keys.s) this.passKeyWasDown = true;
            else if (this.passKeyWasDown) { this.tryToKickBall('pass'); this.passKeyWasDown = false; }
        } else {
            const diff = cpuDifficultyFor(this);
            this.maybeCpuSlideTackle(diff);
            const tac = tacticsForPlayer(this);
            const oppTac = effectiveTactics(this.teamId === 1 ? 2 : 1);
            const pressCapacity = 0.62 + 0.38 * Math.pow(this.stamina / 100, 1.15);
            const diffPress = diff.pressMod * (0.72 + tac.press / 100 * 0.55) * pressCapacity;
            moveSpeed *= diff.speedMod; // velocidade quase igual: dificuldade é inteligência

            let targetX = this.baseX, targetY = this.baseY;

            // O bloco inteiro desliza com a bola, mais forte no ataque do que
            // na defesa: quem está na frente sobe junto, a linha de trás
            // acompanha sem se expor. Antes o deslocamento era igual pra
            // todo mundo e fraco, então o time ficava pra trás da jogada.
            const roleShift = { DEF: 0.30, CDM: 0.38, MID: 0.45, FWD: 0.52 }[this.role] || 0.4;
            let blockShiftX = (ball.x - FIELD_MID_X) * roleShift * (0.72 + diff.supportQuality * 0.28);
            // Linha de defesa: sobe/desce o bloco inteiro (mais nos de trás).
            const lineRole = { DEF: 365, CDM: 280, MID: 200, FWD: 115 }[this.role] || 195;
            blockShiftX += this.attackDir * tac.lineN * lineRole;
            blockShiftX += (teamHasPossession
                ? 230 + tac.m * 42 + tac.tempoN * 55 + (tac.style === 'CONTRA' && tac.counterActive ? 160 : 0)
                : 50 + tac.pressN * 160 + tac.lineN * 72) * this.attackDir;
            targetX += blockShiftX;
            // Compactação lateral: o time inteiro inclina pro lado da bola,
            // mas quem joga aberto mantém a largura do campo.
            const sideSign = Math.sign(this.baseY - FIELD_MID_Y);
            const isWide = Math.abs(this.baseY - FIELD_MID_Y) > 500;
            const compactBase = { DEF: 0.35, CDM: 0.30, MID: 0.22, FWD: 0.15 }[this.role] || 0.25;
            // Largura: time aberto mantém as pontas; fechado/posse compacta.
            const widthBaseY = FIELD_MID_Y + (this.baseY - FIELD_MID_Y) * (0.58 + tac.width / 100 * 0.78);
            const compactY = clamp(compactBase * (1.25 - tac.width / 100 * 0.75)
                + (tac.style === 'POSSE' ? 0.10 : 0), 0.04, 0.62);
            targetY = lerp(widthBaseY, ball.y, isWide ? compactY * 0.45 : compactY);

            const goalX = (this.teamId === teamDefendingLeft) ? FIELD_LEFT : FIELD_RIGHT;
            const enemyGoalX = (this.teamId === teamDefendingLeft) ? FIELD_RIGHT : FIELD_LEFT;
            const carrierRef = ball.owner || ball.intendedReceiver;
            const carrier = (carrierRef && carrierRef.teamId === this.teamId && carrierRef !== this) ? carrierRef : null;

            if (this.role === 'GK') {
                this.gkDefending = false;
                targetX = goalX + (22 * this.attackDir);
                targetY = clamp(FIELD_MID_Y + (ball.y - FIELD_MID_Y) * (0.28 + diff.gkReading * 0.34), FIELD_MID_Y - 108, FIELD_MID_Y + 108);
                if (teamHasPossession && carrier && oppTac.press >= 72 &&
                    (carrier.x - FIELD_MID_X) * this.attackDir < -FIELD_W / 6) {
                    // Goleiro vira saída contra o sufoco: abre ângulo atrás da
                    // linha de pressão em vez de ficar escondido no gol.
                    targetX = goalX + 165 * this.attackDir;
                    targetY = clamp(lerp(FIELD_MID_Y, carrier.y, 0.42), FIELD_MID_Y - 320, FIELD_MID_Y + 320);
                }
                // Bola vindo em direção ao gol: prevê onde ela cruza a linha
                // e vai pra lá, com velocidade conforme o GOL. Antes ficava
                // preso a ±55 num gol de ±104, sem chance nos cantos.
                if (!ball.owner && ball.vx * this.attackDir < -2) {
                    this.gkIncomingFrames = (this.gkIncomingFrames || 0) + 1;
                    const tCross = (goalX - ball.x) / ball.vx;
                    const gkReactFrames = Math.max(1, Math.round(diff.reactionFrames * 0.22));
                    if (tCross > 0 && tCross < 90 && this.gkIncomingFrames > gkReactFrames) {
                        const predY = ball.y + ball.vy * tCross;
                        if (Math.abs(predY - FIELD_MID_Y) < 165) {
                            const golAttr = (this.attrs && this.attrs.GOL) || 60;
                            this.gkDefending = true;
                            targetY = clamp(lerp(FIELD_MID_Y, predY, clamp(diff.gkReading, 0.35, 1)), FIELD_MID_Y - 112, FIELD_MID_Y + 112);
                            moveSpeed = (this.stats.speed / 100) * 3.04 * 1.68 * (0.8 + golAttr * 0.0028);
                        }
                    }
                } else this.gkIncomingFrames = 0;
                const isNearestOwnTeam = (this === closestToBall[this.teamId]);
                if (Math.abs(ball.x - goalX) < 185 && (isNearestOwnTeam || this.isActive)) {
                    // Goleiros com GOL mais alto reagem mais rápido pra defender o chute.
                    const gol = (this.attrs && this.attrs.GOL) || 60;
                    targetX = ball.x; targetY = ball.y; moveSpeed *= (1.05 + gol * 0.0028);
                }
            } else {
                if (teamHasPossession && carrier) {
                    // APOIO: cada função oferece uma opção diferente ao portador,
                    // formando triângulos em vez de todo mundo assistir de longe.
                    // Atacante ataca o espaço à frente, meia abre dos lados,
                    // volante fica atrás como opção de reciclagem e lateral
                    // passa por fora (overlap) quando a bola está no ataque.
                    let spotX = null, spotY = null, spotWeight = 0;
                    const ballInAttack = (ball.x - FIELD_MID_X) * this.attackDir > -250;
                    const supportReach = 1 + tac.tempoN * 0.35
                        + (tac.style === 'CONTRA' && tac.counterActive ? 0.55 : 0)
                        - (tac.style === 'POSSE' ? 0.22 : 0);
                    if (this.role === 'FWD') {
                        spotX = carrier.x + this.attackDir * 270 * supportReach;
                        spotY = carrier.y + (sideSign !== 0 ? sideSign * (265 + tac.widthN * 135) : (carrier.y > FIELD_MID_Y ? -185 : 185));
                        spotWeight = 0.62;
                    } else if (this.role === 'MID') {
                        spotX = carrier.x + this.attackDir * 118 * supportReach;
                        spotY = carrier.y + (sideSign !== 0 ? sideSign * (265 + tac.widthN * 135) : (carrier.y > FIELD_MID_Y ? -245 : 245));
                        spotWeight = 0.55;
                    } else if (this.role === 'CDM') {
                        spotX = carrier.x - this.attackDir * (215 - tac.m * 34);
                        spotY = lerp(carrier.y, FIELD_MID_Y, 0.45);
                        spotWeight = 0.45;
                    } else if (this.role === 'DEF' && isWide && ballInAttack) {
                        // Lateral passa por fora; nas pontas/largura alta, vai à linha de fundo.
                        spotX = carrier.x + this.attackDir * (180 + (tac.style === 'PONTAS' ? 185 : 0) + tac.widthN * 85);
                        spotY = FIELD_MID_Y + (this.baseY - FIELD_MID_Y) * (0.75 + tac.width / 100 * 0.45);
                        spotWeight = tac.style === 'PONTAS' ? 0.62 : 0.42;
                    } else if (this.role === 'DEF') {
                        // Zagueiro sobe a linha atrás da jogada conforme a linha escolhida.
                        spotX = ball.x - this.attackDir * (610 - tac.lineN * 330);
                        spotY = lerp(this.baseY, ball.y, 0.4);
                        spotWeight = 0.4;
                    }
                    const antiPressSupport = oppTac.press >= 72 &&
                        (carrier.x - FIELD_MID_X) * this.attackDir < 0;
                    if (antiPressSupport) {
                        const canBeOutlet = this.role === 'FWD' ||
                            (this.role === 'MID' && Math.abs(this.baseY - FIELD_MID_Y) > 500);
                        const outletCandidates = canBeOutlet ? allPlayers
                            .filter(t => t.teamId === this.teamId && t !== carrier &&
                                (t.role === 'FWD' || (t.role === 'MID' && Math.abs(t.baseY - FIELD_MID_Y) > 500)))
                            .sort((a, b) => (((b.attrs && b.attrs.PAC) || 60) + (b.x - FIELD_MID_X) * this.attackDir * 0.035) -
                                (((a.attrs && a.attrs.PAC) || 60) + (a.x - FIELD_MID_X) * this.attackDir * 0.035)) : [];
                        const isOutlet = outletCandidates[0] === this;
                        if (isOutlet) {
                            // Um atacante fica preso nas costas da linha alta,
                            // no canal, pronto para a bola longa/virada.
                            spotX = FIELD_MID_X + this.attackDir * (305 + Math.max(0, oppTac.lineN) * 235);
                            if (typeof offsideLineInfo === 'function') {
                                const maxS = offsideLineInfo(this.teamId, allPlayers).lineS - 18;
                                if (spotX * this.attackDir > maxS) spotX = maxS * this.attackDir;
                            }
                            spotY = FIELD_MID_Y + (sideSign || (carrier.y > FIELD_MID_Y ? -1 : 1)) * 625;
                            spotWeight = 0.74;
                        } else if (this.role === 'FWD') {
                            spotX = carrier.x + this.attackDir * 130;
                            spotY = carrier.y + (sideSign || 1) * 260;
                            spotWeight = 0.58;
                        } else if (this.role === 'MID') {
                            // Meia abre linha de passe curta e vira opção de virada.
                            spotX = carrier.x - this.attackDir * 68;
                            spotY = carrier.y + (sideSign || (carrier.y > FIELD_MID_Y ? -1 : 1)) * 410;
                            spotWeight = 0.66;
                        } else if (this.role === 'CDM') {
                            spotX = carrier.x - this.attackDir * 290;
                            spotY = lerp(carrier.y, FIELD_MID_Y, 0.55);
                            spotWeight = 0.68;
                        } else if (this.role === 'DEF' && isWide) {
                            // Lateral não sobe no sufoco: fica aberto atrás da
                            // bola como válvula de escape.
                            spotX = carrier.x - this.attackDir * 105;
                            spotY = FIELD_MID_Y + sideSign * 760;
                            spotWeight = 0.68;
                        } else if (this.role === 'DEF') {
                            spotX = carrier.x - this.attackDir * 380;
                            spotY = FIELD_MID_Y + (this.baseY - FIELD_MID_Y) * 1.45;
                            spotWeight = 0.62;
                        }
                    }
                    const transitionSupport = oppTac.press >= 72 &&
                        (carrier.x - FIELD_MID_X) * this.attackDir > -90 &&
                        (tac.style === 'CONTRA' || tac.counterActive ||
                            (carrier.x - FIELD_MID_X) * this.attackDir > 260);
                    if (transitionSupport && (this.role === 'FWD' || this.role === 'MID')) {
                        const runners = allPlayers
                            .filter(t => t.teamId === this.teamId && t !== carrier &&
                                (t.role === 'FWD' || t.role === 'MID'))
                            .sort((a, b) => (((b.attrs && b.attrs.PAC) || 60) -
                                Math.abs(b.y - FIELD_MID_Y) * 0.018) -
                                (((a.attrs && a.attrs.PAC) || 60) -
                                Math.abs(a.y - FIELD_MID_Y) * 0.018));
                        if (runners[0] === this) {
                            // Segundo corredor: ataca o meio à frente do
                            // portador, transformando a saída em chance.
                            spotX = carrier.x + this.attackDir * 375;
                            spotY = lerp(carrier.y, FIELD_MID_Y, 0.62);
                            spotWeight = 0.86;
                            moveSpeed *= 1.30;
                        } else if (runners[1] === this) {
                            // Terceiro homem chega por trás, na entrada da área.
                            spotX = carrier.x + this.attackDir * 185;
                            spotY = lerp(carrier.y, FIELD_MID_Y, 0.78);
                            spotWeight = 0.72;
                            moveSpeed *= 1.12;
                        }
                    }
                    // Jogadores na área: com a bola no terço final, os mais
                    // adiantados (até o número escolhido) atacam a área.
                    const ballProgress = ((ball.x - FIELD_LEFT) / FIELD_W) * (this.attackDir === 1 ? 1 : -1)
                        + (this.attackDir === 1 ? 0 : 1);
                    if (ballProgress > 0.58 && this.role !== 'GK') {
                        const boxCandidates = allPlayers
                            .filter(t => t.teamId === this.teamId && t.role !== 'GK' && t !== carrier)
                            .sort((a, b) => {
                                const rank = r => ({ FWD: 0, MID: 1, CDM: 2, DEF: 3 }[r] ?? 4);
                                return rank(a.role) - rank(b.role) || Math.abs(b.baseY - FIELD_MID_Y) - Math.abs(a.baseY - FIELD_MID_Y);
                            });
                        const boxIndex = boxCandidates.indexOf(this);
                        if (boxIndex !== -1 && boxIndex < tac.box) {
                            const enemyGoal = (this.teamId === teamDefendingLeft) ? FIELD_RIGHT : FIELD_LEFT;
                            const offsets = [[190, 0], [300, -190], [300, 190], [430, -95], [430, 95], [560, 0]];
                            const off = offsets[boxIndex % offsets.length];
                            spotX = enemyGoal - this.attackDir * off[0];
                            spotY = FIELD_MID_Y + off[1] + (sideSign * 24);
                            spotWeight = 0.78;
                        }
                    }
                    if (spotX !== null) {
                        const w = clamp(spotWeight * diff.supportQuality, 0.08, 0.9);
                        targetX = lerp(targetX, clamp(spotX, FIELD_LEFT + 25, FIELD_RIGHT - 25), w);
                        targetY = lerp(targetY, clamp(spotY, FIELD_TOP + 30, FIELD_BOTTOM - 30), w);
                    }
                }

                if (!ball.owner && ball.intendedReceiver === this) {
                    // Destinatário do passe corre ao encontro da bola, prevendo
                    // onde ela vai estar, em vez de esperar parado ela chegar.
                    const ballSpeed = Math.hypot(ball.vx, ball.vy);
                    const meetT = clamp(Math.hypot(ball.x - this.x, ball.y - this.y) / Math.max(4, ballSpeed), 0, 22);
                    targetX = ball.x + ball.vx * meetT * 0.8;
                    targetY = ball.y + ball.vy * meetT * 0.8;
                    moveSpeed *= 1.28;
                } else if (!ball.owner && this === closestToBall[this.teamId]) {
                    // Antecipação: nível alto corre para onde a bola vai estar.
                    targetX = ball.x + ball.vx * diff.anticipation * 7;
                    targetY = ball.y + ball.vy * diff.anticipation * 7;
                    moveSpeed *= 1.28;
                } else if (ball.owner && ball.owner.teamId !== this.teamId) {
                    if (this === closestToBall[this.teamId]) {
                        // Pressão: intensidade alta sufoca o portador em
                        // qualquer lugar; baixa espera contido, do lado do
                        // próprio gol, e só morde perto da área.
                        const ballInOppHalf = (ball.x - FIELD_MID_X) * this.attackDir > 0;
                        if (tac.press < 38 && ballInOppHalf && this.role !== 'FWD') {
                            targetX = lerp(ball.x, goalX, 0.30);
                            targetY = lerp(ball.y, FIELD_MID_Y, 0.30);
                            moveSpeed *= 0.92;
                        } else {
                            targetX = ball.x + ball.owner.vx * diff.anticipation * 9;
                            targetY = ball.y + ball.owner.vy * diff.anticipation * 9;
                            moveSpeed *= (1.02 + diffPress * 0.11);
                        }
                    } else if (this.role === 'DEF' || this.role === 'CDM' ||
                        ((tac.press >= 72 || tac.line <= 42 || tac.style === 'CONTRA' ||
                            tac.style === 'RETRANCA') && this.role === 'MID')) {
                        // Marcação homem a homem (P4): cada volante/zagueiro pega
                        // um adversário e fica do lado do gol dele. Reatribui a
                        // cada 30 quadros, só quem está a até 300px da posição.
                        this.markTimer = (this.markTimer || 0) - 1;
                        if (this.markTimer <= 0) {
                            this.markTimer = Math.max(8, diff.reactionFrames);
                            let bestMark = null, bestMarkDist = diff.markRange * (0.72 + tac.press / 100 * 0.55);
                            allPlayers.forEach(o => {
                                if (o.teamId === this.teamId || o.role === 'GK' || o === ball.owner) return;
                                const d = Math.hypot(o.x - this.baseX, o.y - this.baseY);
                                const taken = allPlayers.some(t => t.teamId === this.teamId && t !== this && t.markTarget === o);
                                if (d < bestMarkDist && !taken) { bestMarkDist = d; bestMark = o; }
                            });
                            this.markTarget = bestMark;
                        }
                        // Segundo homem: o segundo mais perto do portador fecha
                        // a 60px dele, do lado do gol, sem ir no bote.
                        const matesByDist = allPlayers
                            .filter(t => t.teamId === this.teamId && t.role !== 'GK')
                            .sort((a, b) => Math.hypot(a.x - ball.x, a.y - ball.y) - Math.hypot(b.x - ball.x, b.y - ball.y));
                        if ((diff.secondMan || tac.press >= 75) && matesByDist[1] === this) {
                            targetX = ball.x - this.attackDir * diff.secondManGap * (1.25 - tac.press / 100 * 0.5);
                            targetY = lerp(ball.y, FIELD_MID_Y, 0.25);
                            moveSpeed *= 0.92 + pressCapacity * 0.16;
                        } else if (this.markTarget) {
                            const tight = clamp(diff.markTightness * (0.75 + tac.press / 100 * 0.5) * pressCapacity, 0.15, 1);
                            const exposedGap = diff.markGap + Math.max(0, tac.lineN) * 34;
                            targetX = lerp(targetX, this.markTarget.x - this.attackDir * exposedGap, tight);
                            targetY = lerp(targetY, this.markTarget.y, tight);
                        } else {
                            const coverX = lerp(ball.x, goalX, clamp(0.38 - tac.lineN * 0.13, 0.18, 0.58));
                            const coverY = lerp(ball.y, FIELD_MID_Y, 0.35);
                            const cw = clamp(0.45 * diff.coverQuality, 0.12, 0.72);
                            targetX = lerp(targetX, coverX, cw);
                            targetY = lerp(targetY, coverY, cw);
                        }
                    }
                }

                if (this.makingRun && this.role !== 'GK' && ball.intendedReceiver !== this) {
                    this.runTimer--;
                    if (this.runTimer <= 0) this.makingRun = false;
                    else { targetX = this.runTargetX; targetY = this.runTargetY; moveSpeed *= 1.25; }
                }

                // Sem a bola contra pressão alta, um atacante não volta para
                // dentro do sufoco: fica no canal atrás da linha, obrigando
                // a defesa adversária a respeitar a bola longa.
                if (!teamHasPossession && oppTac.press >= 72 &&
                    (this.role === 'FWD' || (this.role === 'MID' && Math.abs(this.baseY - FIELD_MID_Y) > 500)) &&
                    (ball.x - FIELD_MID_X) * this.attackDir < 120 &&
                    ball.intendedReceiver !== this && this.recoveryTimer <= 0) {
                    const outletCandidates = allPlayers
                        .filter(t => t.teamId === this.teamId &&
                            (t.role === 'FWD' || (t.role === 'MID' && Math.abs(t.baseY - FIELD_MID_Y) > 500)))
                        .sort((a, b) => (((b.attrs && b.attrs.PAC) || 60) + (b.x - FIELD_MID_X) * this.attackDir * 0.035) -
                            (((a.attrs && a.attrs.PAC) || 60) + (a.x - FIELD_MID_X) * this.attackDir * 0.035));
                    if (outletCandidates[0] === this && this !== closestToBall[this.teamId]) {
                        targetX = FIELD_MID_X + this.attackDir * (250 + Math.max(0, oppTac.lineN) * 190);
                        if (typeof offsideLineInfo === 'function') {
                            const maxS = offsideLineInfo(this.teamId, allPlayers).lineS - 18;
                            if (targetX * this.attackDir > maxS) targetX = maxS * this.attackDir;
                        }
                        targetY = FIELD_MID_Y + (sideSign || (ball.y > FIELD_MID_Y ? -1 : 1)) * 625;
                        moveSpeed *= 0.96;
                    }
                }

                // Recomposição: quem estava adiantado quando a bola foi
                // perdida não volta instantaneamente. O mais perto pode
                // contrapressionar; os outros precisam virar o corpo e
                // correr para o lado do gol, abrindo a janela do contra-ataque.
                if (this.recoveryTimer > 0 && ball.intendedReceiver !== this) {
                    const recoveryX = ball.x - this.attackDir * (230 + Math.max(0, tac.lineN) * 90);
                    const recoveryY = lerp(this.baseY, ball.y, 0.38);
                    targetX = lerp(targetX, recoveryX, 0.72);
                    targetY = lerp(targetY, recoveryY, 0.62);
                    moveSpeed *= 0.58 + 0.34 * (this.stamina / 100);
                }
            }

            let nearestOppDist = Infinity;
            if (ball.owner === this) {
                allPlayers.forEach(o => { if (o.teamId !== this.teamId) nearestOppDist = Math.min(nearestOppDist, Math.hypot(this.x - o.x, this.y - o.y)); });

                const angleToGoal = Math.atan2(FIELD_MID_Y - this.y, enemyGoalX - this.x);
                const baseAngle = this.attackDir === 1 ? 0 : Math.PI;
                const distGoal = Math.abs(enemyGoalX - this.x);
                const cuttingInside = oppTac.press >= 72 && distGoal < 980 &&
                    (this.x - FIELD_MID_X) * this.attackDir > -90;
                const aimAngle = distGoal < 400 || cuttingInside ? angleToGoal : baseAngle;

                let bestAng = aimAngle, bestProbeScore = -Infinity;
                [-0.7, -0.35, 0, 0.35, 0.7].forEach(off => {
                    const ang = aimAngle + off;
                    const dx = Math.cos(ang), dy = Math.sin(ang);
                    const probeX = clamp(this.x + dx * 120, FIELD_LEFT + 15, FIELD_RIGHT - 15);
                    const probeY = clamp(this.y + dy * 120, FIELD_TOP + 20, FIELD_BOTTOM - 20);
                    let clearance = Infinity;
                    allPlayers.forEach(o => { if (o.teamId !== this.teamId) clearance = Math.min(clearance, Math.hypot(probeX - o.x, probeY - o.y)); });
                    // Espaço livre + progresso em direção ao gol + fugir da
                    // ponta: conduzir pra frente, não só escapar do marcador.
                    const progress = (probeX - this.x) * this.attackDir;
                    const probeScore = Math.min(170, clearance) + progress * 0.45 -
                        Math.abs(probeY - FIELD_MID_Y) * (cuttingInside ? 0.16 : 0.07);
                    if (probeScore > bestProbeScore) { bestProbeScore = probeScore; bestAng = ang; }
                });
                
                targetX = clamp(this.x + Math.cos(bestAng) * 120, FIELD_LEFT + 15, FIELD_RIGHT - 15);
                targetY = clamp(this.y + Math.sin(bestAng) * 120, FIELD_TOP + 20, FIELD_BOTTOM - 20);
                moveSpeed *= 1.05 + tac.tempoN * 0.07
                    + (tac.style === 'CONTRA' && tac.counterActive ? 0.16 : 0)
                    + (cuttingInside ? 0.36 : 0);
            }

            if (ball.gkHands && ball.owner && ball.owner.teamId !== this.teamId && this.role !== 'GK') {
                const gkGoalX = (ball.owner.teamId === teamDefendingLeft) ? FIELD_LEFT : FIELD_RIGHT;
                const boxEdgeX = gkGoalX + ball.owner.attackDir * PENALTY_BOX_DEPTH;
                const insideX = ball.owner.attackDir === 1 ? targetX < boxEdgeX : targetX > boxEdgeX;
                if (insideX && Math.abs(targetY - FIELD_MID_Y) < PENALTY_BOX_HALF_H) {
                    targetX = boxEdgeX + ball.owner.attackDir * 30;
                }
            }

            // Sem a bola e com o time em posse, o apoio não passa da linha
            // do penúltimo defensor (nem da bola): fica em condição legal
            // esperando o passe. Quem já é o destinatário corre pra bola.
            if (teamHasPossession && this.role !== 'GK' && ball.intendedReceiver !== this &&
                ball.owner && ball.owner.teamId === this.teamId &&
                typeof offsideLineInfo === 'function') {
                const line = offsideLineInfo(this.teamId, allPlayers);
                const limitS = Math.max(line.lineS, ball.x * this.attackDir) - 10;
                if (targetX * this.attackDir > limitS) targetX = limitS * this.attackDir;
            }

            let sepX = 0, sepY = 0;
            allPlayers.forEach(o => {
                if (o !== this && o.teamId === this.teamId) {
                    const d = Math.hypot(this.x - o.x, this.y - o.y);
                    if (d > 0 && d < 42) { sepX += (this.x - o.x) / d; sepY += (this.y - o.y) / d; }
                }
            });
            const dirX = (targetX - this.x) + sepX * 16, dirY = (targetY - this.y) + sepY * 16;
            const dist = Math.hypot(dirX, dirY);
            if (dist > 5) {
                // Longe do ponto de apoio, corre de verdade pra chegar junto
                // na jogada; perto, desacelera pra não ficar tremendo no lugar.
                // (Antes era sempre 0.88x: companheiro mais lento que o
                // portador nunca alcançava o ataque.)
                let pace = this.gkDefending ? 1 : (dist > 200 ? 1.22 : (dist > 70 ? 1.05 : 0.62));
                if (this.recoveryTimer > 0) pace = Math.min(pace, 0.86);
                if (ball.owner && ball.owner.teamId !== this.teamId &&
                    (this.x - ball.owner.x) * ball.owner.attackDir < -25) {
                    pace = Math.min(pace, 1.00); // perseguir por trás não é teleporte
                }
                targetVx = (dirX / dist) * (moveSpeed * pace); targetVy = (dirY / dist) * (moveSpeed * pace);
                this.facingX = dirX / dist; this.facingY = dirY / dist;
            }
            if (this.decisionCooldown > 0) this.decisionCooldown--;
            if (ball.owner === this && ball.gkHands && this.kickCooldown <= 0 && this.decisionCooldown <= 0) {
                this.tryToKickBall('ai');
            } else if (ball.owner === this && this.kickCooldown <= 0 && this.decisionCooldown <= 0) {
                // Utility AI: "segurar", "chutar" e "passar" competem entre si por uma
                // nota calculada com o contexto da jogada (ver evaluateAttackOptions),
                // em vez de um if/else fixo decidindo sempre na mesma ordem.
                const options = evaluateAttackOptions(this, nearestOppDist);
                const best = chooseAttackOption(options);
                if (best.type === 'HOLD') {
                    this.dribbleTimer--;
                    // Tempo de reação: CPU de nível baixo demora mais para
                    // reavaliar a jogada; a de nível alto decide quase já.
                    const antiPressHold = oppTac.press >= 72 &&
                        (this.x - FIELD_MID_X) * this.attackDir < 0;
                    this.decisionCooldown = Math.max(2, Math.round(diff.reactionFrames * 0.45 *
                        (1 - tac.tempoN * 0.35) * (antiPressHold ? 0.45 : 1)));
                } else {
                    this.tryToKickBall('ai');
                }
            }
        }

        if (this.kickCooldown > 0) this.kickCooldown--;

        const lf = humanControlled ? 0.16 : (this.gkDefending ? 0.35 : 0.18);
        this.vx = lerp(this.vx, targetVx, lf); this.vy = lerp(this.vy, targetVy, lf);

        this.moving = Math.hypot(this.vx, this.vy) > 0.3;
        if (this.moving) this.animPhase += Math.hypot(this.vx, this.vy) * 0.145; // ciclo de corrida pela distância: sem patinar

        this.x += this.vx; this.y += this.vy;
        if (ball.gkHands && ball.owner && ball.owner.teamId !== this.teamId && this.role !== 'GK') {
            const gkGoalX = (ball.owner.teamId === teamDefendingLeft) ? FIELD_LEFT : FIELD_RIGHT;
            const boxEdgeX = gkGoalX + ball.owner.attackDir * PENALTY_BOX_DEPTH;
            const insideX = ball.owner.attackDir === 1 ? this.x < boxEdgeX : this.x > boxEdgeX;
            if (insideX && Math.abs(this.y - FIELD_MID_Y) < PENALTY_BOX_HALF_H) {
                this.x += ball.owner.attackDir * 6;
            }
        }
        this.x = clamp(this.x, FIELD_LEFT + 2, FIELD_RIGHT - 2);
        this.y = clamp(this.y, FIELD_TOP + 4, FIELD_BOTTOM - 4);
        
        if (isSprinting && this.moving) {
            this.sprintTrail.push({ x: this.x, y: this.y });
            if (this.sprintTrail.length > 6) this.sprintTrail.shift();
        } else if (this.sprintTrail.length > 0) {
            this.sprintTrail.shift();
        }
    }

    updateCelebration() {
        if (this.teamId === celebrationTeamId && this.celebSlot) {
            const dirX = this.celebSlot.x - this.x, dirY = this.celebSlot.y - this.y;
            const dist = Math.hypot(dirX, dirY);
            const speed = 4.2;
            if (dist > 4) {
                this.vx = (dirX / dist) * speed; this.vy = (dirY / dist) * speed;
                this.facingX = dirX / dist; this.facingY = dirY / dist;
                this.x += this.vx; this.y += this.vy;
                this.moving = true; this.animPhase += speed * 0.145;
            } else { this.vx = 0; this.vy = 0; this.moving = false; }
        } else {
            this.vx = lerp(this.vx, 0, 0.1); this.vy = lerp(this.vy, 0, 0.1);
            this.x += this.vx; this.y += this.vy;
            this.moving = false;
        }
    }

    // Carrinho da CPU: último recurso contextual, sem spam. Só quando o
    // portador escapou/perto da área/contra-ataque, de frente e com chance
    // real de acertar a bola; cooldown por jogador e por time.
    maybeCpuSlideTackle(diff) {
        if (this.role === 'GK' || this.isSentOff || this.kickCooldown > 0 ||
            this.slideCooldown > 0 || this.poseTimer > 0) return;
        const carrier = ball.owner;
        if (!carrier || carrier.teamId === this.teamId || carrier.role === 'GK') return;
        if (typeof cpuSlideTeamAt !== 'undefined' &&
            cpuSlideTeamAt[this.teamId] != null &&
            matchTimer > cpuSlideTeamAt[this.teamId] - 9) return; // ~9s de relógio entre carrinhos do time
        const dx = carrier.x - this.x, dy = carrier.y - this.y;
        const dist = Math.hypot(dx, dy);
        if (dist < 20 || dist > 78) return;
        const facingDot = (this.facingX * dx + this.facingY * dy) / (dist || 1);
        if (facingDot < 0.35) return; // sem ângulo: não vai
        const behind = (this.x - carrier.x) * carrier.attackDir < -8;
        if (behind) return; // por trás é falta/cartão: a CPU evita
        const ownGoalX = this.teamId === teamDefendingLeft ? FIELD_LEFT : FIELD_RIGHT;
        const carrierToGoal = Math.abs(ownGoalX - carrier.x);
        const carrierSpeed = Math.hypot(carrier.vx, carrier.vy);
        const defendersBack = allPlayers.filter(p => p.teamId === this.teamId &&
            p.role !== 'GK' && (p.x - carrier.x) * carrier.attackDir < 0).length;
        let danger = 0;
        if (carrierToGoal < PENALTY_BOX_DEPTH + 260) danger += 0.45;      // perto da área
        if (carrierSpeed > 2.6 && defendersBack <= 2) danger += 0.4;      // contra-ataque
        if ((carrier.x - this.x) * carrier.attackDir > 6) danger += 0.3;  // escapou do marcador
        if (carrierToGoal < FIELD_W * 0.32) danger += 0.25;
        if (danger < 0.45) return;
        const defSkill = (this.attrs && this.attrs.DEF) || 55;
        const chance = clamp(0.024 * danger * diff.tackleMod *
            (0.7 + defSkill / 160), 0, 0.05); // por quadro, na janela curta
        if (Math.random() > chance) return;
        this.slideCooldown = 600; // ~10s por jogador
        if (typeof cpuSlideTeamAt !== 'undefined') cpuSlideTeamAt[this.teamId] = matchTimer;
        this.facingX = dx / dist; this.facingY = dy / dist;
        this.tryTackle({ cpu: true, range: 82, danger });
    }

    tryTackle(opts) {
        opts = opts || {};
        if (this.isSentOff || this.kickCooldown > 0) return;
        this.poseKind = 'tackle'; this.poseTimer = 16; this.poseDuration = 16;
        if (opts.cpu && typeof tackleStats !== 'undefined') tackleStats.cpuSlides++;

        let bestTarget = null, bestDist = Infinity;
        allPlayers.forEach(p => {
            if (p === this || p.teamId === this.teamId || p.isSentOff) return;
            const d = Math.hypot(this.x - p.x, this.y - p.y);
            if (d < bestDist) { bestDist = d; bestTarget = p; }
        });

        if (!bestTarget || bestDist > (opts.range || 24)) return;

        const ballNearby = Math.hypot(ball.x - this.x, ball.y - this.y) < (opts.cpu ? 46 : 18) ||
            (ball.owner && ball.owner === bestTarget) ||
            Math.hypot(ball.x - bestTarget.x, ball.y - bestTarget.y) < 18;

        if (ballNearby) {
            const defSkill = (this.attrs && this.attrs.DEF) || 55;
            const driSkill = (bestTarget.attrs && bestTarget.attrs.DRI) || 55;
            let stealChance = clamp(0.45 + (defSkill - driSkill) * 0.013, 0.18, 0.88);
            if (opts.cpu) {
                // De frente e perto acerta mais; longe/no limite, erra e faz falta.
                stealChance = clamp(stealChance + 0.16 - Math.max(0, bestDist - 34) * 0.008, 0.15, 0.92);
            }
            if (Math.random() < stealChance) {
                if (opts.cpu && typeof tackleStats !== 'undefined') tackleStats.cpuSuccess++;
                ball.owner = bestDist < 32 ? this : null;
                ball.x = bestTarget.x; ball.y = bestTarget.y;
                ball.vx = (bestTarget.x - this.x) * 0.25 + this.facingX * 7;
                ball.vy = (bestTarget.y - this.y) * 0.25 + this.facingY * 7;
                ball.vz = 2;
                ball.intendedReceiver = null;
                ball.isSupercharged = false; ball.shotInfo = null;
                if (typeof noteBallTouch === 'function') noteBallTouch(this, 'tackle');
                if (typeof noteOffsideOpponentTouch === 'function') noteOffsideOpponentTouch(this);
                globalPossession = this.teamId;
                if (this.teamId === 1) activePlayer = this;
                this.kickCooldown = 22;
                bestTarget.kickCooldown = 12;
                matchMessage = `${this.pname.toUpperCase()} ROUBA A BOLA NO CARRINHO!`;
                messageTimer = 80;
                return;
            }
        }

        if (opts.cpu && typeof tackleStats !== 'undefined') tackleStats.cpuFouls++;
        const behind = (this.x - bestTarget.x) * bestTarget.attackDir < -8;
        applyFoul(this, bestTarget, 'tackle', {
            cardChance: behind ? 0.8 : (opts.danger > 0.9 ? 0.5 : 0.34),
        });
    }

    tryToKickBall(actionType) {
        if (ball.owner !== this && actionType !== 'launch') return;
        let tx = 0, ty = 0, power = 0, loft = 0;
        let aiKickType = null;
        let aiShotInfo = null;

        if (actionType === 'shoot') {
            const chu = (this.attrs && this.attrs.CHU) || 60;
            const charge = clamp((this.chargeAmount || 0) / 42, 0, 1);
            const enemyGoalX = (this.teamId === teamDefendingLeft) ? FIELD_RIGHT : FIELD_LEFT;
            const distToGoal = Math.max(60, Math.abs(enemyGoalX - this.x));
            let nearestOppDist = Infinity;
            allPlayers.forEach(o => {
                if (o.teamId !== this.teamId && !o.isSentOff) {
                    nearestOppDist = Math.min(nearestOppDist, Math.hypot(o.x - this.x, o.y - this.y));
                }
            });
            const pressure = clamp((115 - nearestOppDist) / 115, 0, 1);
            const movement = clamp(Math.hypot(this.vx, this.vy) / 3.2, 0, 1.35);

            // Forca separada da elevacao (pedido do Romulo):
            // - Segurando Q durante a carga: chute RASTEIRO em qualquer
            //   carga; a barra cheia so aumenta a velocidade, nao a altura.
            // - Sem Q: o angulo de saida sobe progressivamente com a carga;
            //   carga maxima pode buscar o angulo ou isolar conforme erro.
            power = 12 + chu * 0.040 + Math.pow(charge, 1.35) * (8.5 + chu * 0.065);
            const lowShot = !!(this.lowShotCharged || (typeof keys !== 'undefined' && keys.q));
            this.lowShotCharged = false;
            if (lowShot) {
                // So um erro minimo pode tirar a bola do chao (apice < ~1).
                loft = Math.random() * (0.18 + pressure * 0.30 + (100 - chu) * 0.003);
            } else {
                const launchDeg = 1.5 + Math.pow(charge, 1.5) * 8.5;
                const loftError = 0.10 + (100 - chu) * 0.008 + pressure * 0.45 +
                    Math.max(0, movement - 0.55) * 0.40 + Math.pow(charge, 2) * 0.85;
                loft = Math.max(0.15, power * Math.tan(launchDeg * Math.PI / 180) +
                    (Math.random() * 2 - 1) * loftError);
            }

            // A direção do corpo/setas escolhe o lado. Se estiver virado para
            // o gol, a mira é atraída para o canto daquele lado (não para o
            // meio), permitindo buscar o ângulo; mirar para fora continua fora.
            const baseAngle = Math.atan2(this.facingY, this.facingX);
            const goalAngle = Math.atan2(FIELD_MID_Y - this.y, enemyGoalX - this.x);
            let angleDiff = baseAngle - goalAngle;
            while (angleDiff > Math.PI) angleDiff -= Math.PI * 2;
            while (angleDiff < -Math.PI) angleDiff += Math.PI * 2;
            let aimAngle = baseAngle;
            let targetY = this.y + Math.tan(baseAngle) * (enemyGoalX - this.x);
            if (Math.abs(angleDiff) < 0.95) {
                const side = Math.abs(this.facingY) > 0.12
                    ? Math.sign(this.facingY)
                    : (this.y <= FIELD_MID_Y ? 1 : -1);
                const placement = 28 + Math.abs(this.facingY) * 54 + charge * 18 + clamp((chu - 55) / 44, 0, 1) * 16;
                targetY = FIELD_MID_Y + side * Math.min(GOAL_HALF + 24, placement);
                const cornerAngle = Math.atan2(targetY - this.y, enemyGoalX - this.x);
                aimAngle = lerp(baseAngle, cornerAngle, 0.55); // respeita mais as setas; mirar no canto busca o angulo
            }
            const inaccuracy = clamp(
                (100 - chu) * 0.00135 + pressure * 0.034 +
                Math.max(0, movement - 0.5) * 0.020 + Math.pow(charge, 2) * 0.024,
                0.004, 0.20);
            const shotAngle = aimAngle + (Math.random() * 2 - 1) * inaccuracy;
            const flight = clamp(distToGoal / Math.max(8, power * 0.97), 5, 60);
            const targetZ = Math.max(0, loft * flight - 0.5 * ball.gravity * flight * flight);

            if (typeof noteOffsideKick === 'function') noteOffsideKick(this, 'shoot', null);
            if (typeof noteBallTouch === 'function') noteBallTouch(this, 'shot');
            ball.shotInfo = {
                teamId: this.teamId, shooter: this, power, charge,
                targetY, targetZ, quality: chu, lowShot
            };
            if (matchState === 'PLAYING' && typeof audioManager !== 'undefined') {
                audioManager.playEffect('kick', clamp(0.30 + charge * 0.70, 0.30, 1));
            }
            ball.x = this.x + this.facingX * 15; ball.y = this.y + this.facingY * 15 + 6; ball.z = 0;
            ball.vx = Math.cos(shotAngle) * power; ball.vy = Math.sin(shotAngle) * power; ball.vz = loft;
            ball.isSupercharged = charge > 0.62;
            ball.owner = null; ball.intendedReceiver = null; ball.gkHands = false; this.kickCooldown = 20; globalPossession = this.teamId;
            this.poseKind = 'kick'; this.poseTimer = 14; this.poseDuration = 14;
            if (this.teamId === 1) stats.shots1++; else stats.shots2++;
            return;
        } else if (actionType === 'pass') {
            // Alvo do passe: direção das setas (ou facing) + avanço + linha
            // livre. Goleiro só entra se apontar direto pra ele.
            let aimX = this.facingX, aimY = this.facingY;
            const kx = (keys.ArrowRight ? 1 : 0) - (keys.ArrowLeft ? 1 : 0);
            const ky = (keys.ArrowDown ? 1 : 0) - (keys.ArrowUp ? 1 : 0);
            if (kx !== 0 || ky !== 0) { const kl = Math.hypot(kx, ky); aimX = kx / kl; aimY = ky / kl; }
            let best = null, bestScore = -Infinity;
            allPlayers.forEach(p => {
                if (p.teamId === this.teamId && p !== this) {
                    const dx = p.x - this.x, dy = p.y - this.y, len = Math.hypot(dx, dy);
                    if (len > 0 && len < 690) {
                        const dot = (dx / len) * aimX + (dy / len) * aimY;
                        if (p.role === 'GK' && dot <= 0.85) return;
                        if (dot <= 0.2) return;
                        let laneClearance = Infinity;
                        const segLen2 = dx * dx + dy * dy || 1;
                        allPlayers.forEach(o => {
                            if (o.teamId === this.teamId) return;
                            const t = clamp(((o.x - this.x) * dx + (o.y - this.y) * dy) / segLen2, 0, 1);
                            laneClearance = Math.min(laneClearance, Math.hypot(o.x - (this.x + dx * t), o.y - (this.y + dy * t)));
                        });
                        const advance = dx * this.attackDir;
                        const score = dot * 200 + advance * 0.5 + Math.min(160, laneClearance) * 0.8 - len * 0.3;
                        if (score > bestScore) { bestScore = score; best = p; }
                    }
                }
            });
            const pas = (this.attrs && this.attrs.PAS) || 60;
            if (best) {
                ball.intendedReceiver = best;
                // PAS mais alto = antecipa melhor o movimento do companheiro e passa mais firme
                const lead = 10 + pas * 0.08;
                tx = best.x + best.vx * lead; ty = best.y + best.vy * lead; power = clamp(Math.hypot(best.x - this.x, best.y - this.y) * 0.040, 10.5, 19) + pas * 0.018;
            }
            else { tx = this.x + this.facingX * 175; ty = this.y + this.facingY * 175; power = 11.5; }
            loft = 1.5;
        } else if (actionType === 'launch') {
            const pas = (this.attrs && this.attrs.PAS) || 60;
            const charge = clamp((this.chargeAmount || 0), 0, 30);
            power = 13 + pas * 0.09 + charge * 0.72;
            tx = this.x + this.facingX * (150 + charge * 8);
            ty = this.y + this.facingY * (150 + charge * 8);
            loft = 1.7 + charge * 0.055;
            this.isChargingLongPass = false; this.chargeAmount = 0;
        } else if (actionType === 'ai') {
            // Mesma Utility AI da decisão de segurar a bola (evaluateAttackOptions),
            // mas aqui já foi decidido que a bola sai — então SEGURAR é descartada e
            // CHUTAR/PASSAR/CHUTÃO competem entre si pela nota mais alta.
            const rawOptions = evaluateAttackOptions(this, null);
            const options = rawOptions.filter(o => o.type !== 'HOLD');
            options.rlFeatures = rawOptions.rlFeatures; // .filter() perde propriedades extras do array original
            const best = chooseAttackOption(options);
            aiKickType = best.type;
            const result = best.build();
            tx = result.tx; ty = result.ty; power = result.power; loft = result.loft; aiShotInfo = result.shot || null;

            if (!result.mate) ball.intendedReceiver = null;
            if (result.mate) ball.intendedReceiver = result.mate;
            if (best.type === 'PASS' && result.mate) {
                // Tocou e passou: continua correndo pra receber de volta
                // mais à frente (tabela), em vez de parar onde soltou a bola.
                this.makingRun = true;
                this.runTimer = 75 + Math.floor(Math.random() * 40);
                this.runTargetX = clamp(this.x + this.attackDir * 345, FIELD_LEFT + 20, FIELD_RIGHT - 20);
                this.runTargetY = clamp(this.y + (Math.random() < 0.5 ? -118 : 118), FIELD_TOP + 25, FIELD_BOTTOM - 25);
            }
        }

        // Impedimento/VAR: fotografa as posições antes de a bola sair.
        if (typeof noteOffsideKick === 'function') {
            noteOffsideKick(this, actionType === 'ai' ? aiKickType : actionType, ball.intendedReceiver);
        }
        const dx = tx - this.x, dy = ty - this.y, len = Math.hypot(dx, dy) || 1;
        if (typeof noteBallTouch === 'function') {
            noteBallTouch(this, aiKickType === 'SHOOT' ? 'shot' : 'kick');
        } else ball.lastKickPlayer = this;
        ball.shotInfo = aiKickType === 'SHOOT' && aiShotInfo ? {
            teamId: this.teamId, shooter: this, power,
            charge: aiShotInfo.charge, targetY: aiShotInfo.targetY,
            targetZ: aiShotInfo.targetZ, quality: aiShotInfo.quality,
            lowShot: !!aiShotInfo.lowShot
        } : null;
        if (matchState === 'PLAYING' && typeof audioManager !== 'undefined') {
            const isShot = actionType === 'launch' || aiKickType === 'SHOOT' || aiKickType === 'CLEAR';
            audioManager.playEffect('kick', clamp(power / (isShot ? 30 : 36), 0.22, 1));
        }
        ball.x = this.x + (dx / len) * 15; ball.y = this.y + (dy / len) * 15 + 6; ball.z = 0;
        ball.vx = (dx / len) * power; ball.vy = (dy / len) * power; ball.vz = loft;
        ball.isSupercharged = !!(aiShotInfo && aiShotInfo.charge > 0.62); ball.owner = null; ball.gkHands = false; this.kickCooldown = 18; globalPossession = this.teamId;
        this.poseKind = (actionType === 'pass' || aiKickType === 'PASS') ? 'pass' : 'kick';
        this.poseTimer = this.poseKind === 'pass' ? 11 : 14;
        this.poseDuration = this.poseTimer;
        if (actionType === 'launch') ball.intendedReceiver = null;
        // Finalização conta quando a bola é chutada em direção ao gol
        // adversário de perto o bastante, venha de chute, passe ou chutão.
        const enemyGoalX2 = (this.teamId === teamDefendingLeft) ? FIELD_RIGHT : FIELD_LEFT;
        const toGoalX = enemyGoalX2 - this.x, toGoalY = FIELD_MID_Y - this.y;
        const toGoalLen = Math.hypot(toGoalX, toGoalY) || 1;
        const aimDot = (ball.vx * toGoalX + ball.vy * toGoalY) / (Math.hypot(ball.vx, ball.vy) * toGoalLen || 1);
        if (toGoalLen < 700 && aimDot > 0.86 && power >= 10) {
            if (this.teamId === 1) stats.shots1++; else stats.shots2++;
        }
    }

    draw(ctx) {
        // Câmera diagonal (Futebol 96): só a posição é projetada para a tela;
        // o sprite continua em pé, sem rotação nem deformação. Na cena de
        // campeão do trailer as coordenadas já são de tela (screenSpace).
        const sp = this.screenSpace ? { x: this.x, y: this.y } : worldToScreen(this.x, this.y);
        const s = persp(this.y) * 1.35 * (this.screenSpace ? 1 : actorViewScale());
        const x = sp.x, y = sp.y;
        const celebrating = isGoalScored && this.teamId === celebrationTeamId;
        const jump = celebrating ? Math.abs(Math.sin(Date.now() / 130 + this.animPhase)) * 5 : 0;

        if (this.isActive) {
            ctx.fillStyle = 'rgba(255,234,0,0.5)';
            this.sprintTrail.forEach(pos => {
                const tp = worldToScreen(pos.x, pos.y);
                ctx.fillRect(tp.x - 2, tp.y + 10 * s, 3, 2);
            });
        }

        const showBlueRing = (this === activePlayer) && !isGoalScored;
        const showRedRing = !isGoalScored && !showBlueRing && this === closestToBall[2] && isHumanPlaying();
        if (showBlueRing || showRedRing) {
            let ringColor = showBlueRing ? '#3d6bff' : '#ff3b3b';
            if (showBlueRing && this.isChargingShoot) ringColor = (Math.floor(Date.now() / 40) % 2 === 0) ? '#FFFFFF' : '#FF2222';
            ctx.lineWidth = 2.4 * s;
            ctx.strokeStyle = ringColor;
            ctx.beginPath(); ctx.ellipse(x, y + 17 * s, 17 * s, 7.5 * s, 0, 0, Math.PI * 2); ctx.stroke();
        }

        // Modelo estilo Futebol 96 aprovado pelo Rômulo, agora em todos
        // os jogadores (linha e goleiros). Direção segue o vetor de
        // movimento projetado na câmera diagonal.
        const svx = this.facingX * CAM_AX + this.facingY * CAM_BX;
        const svy = this.facingX * CAM_AY + this.facingY * CAM_BY;
        const view = svy < -0.32 ? (Math.abs(svx) > 0.75 ? 'diagBack' : 'back')
            : svy > 0.32 ? (Math.abs(svx) > 0.75 ? 'diagFront' : 'front') : 'side';
        const isGK = this.role === 'GK';
        const gkDiving = isGK && !celebrating && ((this.gkDefending && this.moving) ||
            (matchState === 'PENALTIES' && this.moving && Math.abs(this.vy) > 0.5));
        let pose;
        if (celebrating) pose = 'celebrate';
        else if (this.isChargingShoot) pose = 'kickPrep';
        else if (this.poseTimer > 0 && this.poseKind) pose = this.poseKind;
        else if (gkDiving) pose = 'gkDive';
        else if (this.kickCooldown > 13) pose = 'kick';
        else if (this.moving) pose = 'run';
        else if (isGK) pose = 'gkReady';
        else pose = 'stand';
        const kit = {
            shirt: this.shirt, shirt2: this.shirt2, pattern: this.kitPattern,
            shorts: this.shorts, sock: this.sock, trim: this.trim,
        };
        // Modelo novo do pack de sprites (8 direções, corrida de 8 quadros,
        // chute em 4 tempos, comemoração). A folha já traz a sombra.
        const drewSprite = typeof drawPlayerSpriteV2 === 'function' &&
            drawPlayerSpriteV2(ctx, x, y + 17 * s - jump, 70 * s, {
                svx, svy, pose, flip: svx < 0, phase: this.animPhase,
                poseTimer: this.poseTimer, poseDuration: this.poseDuration,
                charge: clamp((this.chargeAmount || 0) / 42, 0, 1),
                stateObj: this,
                // Mergulho sempre de frente p/ câmera, corpo estendido na
                // horizontal da tela p/ o lado da bola (leitura clássica).
                dir: pose === 'gkDive' ? 0 : null,
                diveFlip: pose === 'gkDive' &&
                    ((ball.x - this.x) * CAM_AX + (ball.y - this.y) * CAM_BX) < 0,
                number: this.number, skin: this.skinTone, hair: this.hairColor,
                longSleeve: isGK, gloves: isGK, kit,
            });
        if (!drewSprite) {
            ctx.fillStyle = 'rgba(0,0,0,0.38)';
            ctx.beginPath(); ctx.ellipse(x, y + 17 * s, 13 * s, 5.5 * s, 0, 0, Math.PI * 2); ctx.fill();
            drawPlayer96Cached(ctx, x, y + 17 * s - jump, 68 * s, {
                view, pose: pose === 'kickPrep' ? 'kick' : pose,
                flip: svx < 0, phase: this.animPhase,
                number: this.number, skin: this.skinTone, hair: this.hairColor,
                longSleeve: isGK, gloves: isGK, kit,
            });
        }
        if (celebrating && Math.floor(Date.now() / 250) % 2 === 0) {
            ctx.fillStyle = 'rgba(255,255,255,0.5)';
            ctx.font = `${9 * s}px "Press Start 2P"`;
            ctx.textAlign = 'center';
            ctx.fillText('!', x, y - 34 * s - jump);
        }
    }
}

// ======================================================
// JOGADOR ESTILO FUTEBOL 96 (desenho próprio, do zero)
// Pixel art programática nas proporções observadas do clássico 16-bit:
// cabeça pequena (~1/6 da altura), tronco largo com camisa (~1/3),
// calção curto, pernas longas (~metade), meião, chuteira, número nas
// costas e sombra oval. Nenhum sprite/arte do jogo original é usado;
// é uma recriação de estilo desenhada por código.
// Coordenadas internas: grade de 48 unidades de altura, origem no chão
// (entre os pés), y negativo para cima, +x = direção do olhar/corrida.
// view: 'front' | 'back' | 'side' | 'diagFront' | 'diagBack'
// pose: 'stand'|'run'|'kick'|'pass'|'tackle'|'fall'|'celebrate'|'gkReady'|'gkDive'|'card'
// kit: { shirt, shirt2, pattern:'hoops'|'stripes'|'sash'|'solid'|'referee', shorts, sock, trim }
// o.longSleeve / o.gloves: goleiro (manga comprida + luvas)
// ======================================================
function drawPlayer96(ctx, x, groundY, height, o) {
    o = o || {};
    const kit = o.kit || { shirt: '#c40000', shirt2: '#141414', pattern: 'hoops', shorts: '#ffffff', sock: '#c40000', trim: '#ffffff' };
    const skin = o.skin || '#c88958';
    const hair = o.hair || '#1c1410';
    const view = o.view || 'front';
    const pose = o.pose || 'stand';
    const phase = o.phase || 0;
    const number = o.number == null ? 9 : o.number;
    const u = height / 48;
    const wf = view === 'side' ? 0.58 : (view === 'front' || view === 'back') ? 1 : 0.82;
    const hw = 7.9 * wf;               // meia-largura do tronco (ombros largos)
    const lean = pose === 'run' ? 1.6 : pose === 'kick' ? -1.2 : 0;
    const OUT = 'rgba(24,16,10,0.7)';

    ctx.save();
    ctx.translate(x, groundY + (pose === 'fall' ? height * 0.10 : pose === 'tackle' ? height * 0.05 : pose === 'goalSlide' ? height * 0.22 : 0));
    ctx.scale((o.flip ? -1 : 1) * u, u);
    if (pose === 'goalSlide') ctx.rotate(-0.06);
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';

    const poly = (pts, color, outline) => {
        ctx.beginPath();
        pts.forEach((p, i) => i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]));
        ctx.closePath();
        ctx.fillStyle = color; ctx.fill();
        if (outline !== false) { ctx.strokeStyle = OUT; ctx.lineWidth = 0.55; ctx.stroke(); }
    };
    const rect = (rx, ry, w, h, color) => { ctx.fillStyle = color; ctx.fillRect(rx, ry, w, h); };
    const limb = (pts, w, color) => {
        ctx.beginPath();
        pts.forEach((p, i) => i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]));
        ctx.strokeStyle = color; ctx.lineWidth = w; ctx.stroke();
        // contorno fino dos dois lados do membro (leitura de sprite)
        ctx.strokeStyle = OUT; ctx.lineWidth = 0.4;
    };
    const dark = (c, p) => shadeColor(c, -(p == null ? 18 : p));
    const light = (c, p) => shadeColor(c, p == null ? 16 : p);

    // ---- poses: pontos de pernas e braços ----
    const sw = Math.sin(phase), sw2 = Math.cos(phase);
    let legs, arms;
    if (pose === 'run') {
        // tesoura: uma perna à frente plantada, outra atrás com ponta do pé
        legs = [
            { hip: [-2.6, -21], knee: [-1 + sw * 4.5, -12.5 - Math.max(0, sw) * 2], foot: [sw * 9.5, -1.2 - Math.max(0, -sw) * 3.5], far: true },
            { hip: [2.6, -21], knee: [1 - sw * 4.5, -12.5 - Math.max(0, -sw) * 2], foot: [-sw * 9.5, -1.2 - Math.max(0, sw) * 3.5], far: false },
        ];
        arms = [
            { sh: [-hw + lean, -36], el: [-hw - 1.2 - sw * 2.5, -29.5], hand: [-hw + 0.5 - sw * 4.5, -24], far: true },
            { sh: [hw + lean, -36], el: [hw + 1.2 + sw * 2.5, -29.5], hand: [hw - 0.5 + sw * 4.5, -24], far: false },
        ];
    } else if (pose === 'kick') {
        legs = [
            { hip: [-2.6, -21], knee: [-3.6, -11.5], foot: [-4.4, -1.2], far: true },
            { hip: [2.6, -21], knee: [7.5, -17], foot: [12, -11], far: false },
        ];
        arms = [
            { sh: [-hw + lean, -36], el: [-hw - 3.5, -31], hand: [-hw - 5.5, -26], far: true },
            { sh: [hw + lean, -36], el: [hw + 3, -33], hand: [hw + 5, -29], far: false },
        ];
    } else if (pose === 'celebrate') {
        legs = [
            { hip: [-2.6, -21], knee: [-3.8, -12], foot: [-5, -1.2], far: true },
            { hip: [2.6, -21], knee: [4.2, -13], foot: [5.4, -3.5], far: false },
        ];
        arms = [
            { sh: [-hw, -36], el: [-hw - 3.2, -42], hand: [-hw - 4.6, -49], far: true },
            { sh: [hw, -36], el: [hw + 3.2, -42], hand: [hw + 4.6, -49], far: false },
        ];
    } else if (pose === 'goalSlide') {
        // Comemoração 96: deslizando de joelhos, um braço levantado.
        // Joelhos no chão à frente e canelas recolhidas atrás: o corpo
        // inteiro desce (translate acima), então as pernas compensam.
        legs = [
            { hip: [-2.6, -30.6], knee: [-11.0, -13.1], foot: [-3.5, -11.4], far: true },
            { hip: [2.6, -30.6], knee: [11.0, -13.1], foot: [3.5, -11.4], far: false },
        ];
        arms = [
            { sh: [-hw, -36], el: [-hw - 4.6, -30], hand: [-hw - 7.4, -23], far: true },
            { sh: [hw, -36], el: [hw + 3.2, -44], hand: [hw + 5.0, -52], far: false },
        ];
    } else if (pose === 'pass') {
        // passe curto: perna de apoio plantada, outra tocando a bola à frente
        legs = [
            { hip: [-2.6, -21], knee: [-3.4, -11.5], foot: [-4.2, -1.2], far: true },
            { hip: [2.6, -21], knee: [5.6, -14.5], foot: [8.6, -6.5], far: false },
        ];
        arms = [
            { sh: [-hw + lean, -36], el: [-hw - 2.6, -30.5], hand: [-hw - 3.6, -25.5], far: true },
            { sh: [hw + lean, -36], el: [hw + 2.2, -31.5], hand: [hw + 3.4, -27], far: false },
        ];
    } else if (pose === 'tackle') {
        // carrinho/bote: corpo baixo, perna esticada à frente, outra dobrada
        legs = [
            { hip: [-2.6, -19], knee: [-6.5, -13], foot: [-9.5, -4], far: true },
            { hip: [2.6, -19], knee: [8.5, -10.5], foot: [14.5, -3.5], far: false },
        ];
        arms = [
            { sh: [-hw + lean, -34], el: [-hw - 4, -28], hand: [-hw - 6, -22], far: true },
            { sh: [hw + lean, -34], el: [hw + 3.4, -29], hand: [hw + 5.4, -24], far: false },
        ];
    } else if (pose === 'fall') {
        // queda após falta: pernas dobradas, braços abertos se apoiando
        legs = [
            { hip: [-2.6, -17], knee: [-6, -10], foot: [-8, -2], far: true },
            { hip: [2.6, -17], knee: [6.5, -11], foot: [9, -4.5], far: false },
        ];
        arms = [
            { sh: [-hw + lean, -32], el: [-hw - 4.4, -27], hand: [-hw - 6.4, -21], far: true },
            { sh: [hw + lean, -32], el: [hw + 4.4, -27], hand: [hw + 6.4, -21], far: false },
        ];
    } else if (pose === 'gkReady') {
        // goleiro em posição: joelhos dobrados, braços abertos e baixos
        legs = [
            { hip: [-2.6, -20], knee: [-5, -12], foot: [-6.2, -1.2], far: true },
            { hip: [2.6, -20], knee: [5, -12], foot: [6.2, -1.2], far: false },
        ];
        arms = [
            { sh: [-hw, -35.5], el: [-hw - 3.8, -30], hand: [-hw - 4.6, -24.5], far: true },
            { sh: [hw, -35.5], el: [hw + 3.8, -30], hand: [hw + 4.6, -24.5], far: false },
        ];
    } else if (pose === 'gkDive') {
        // voo do goleiro: braços esticados para o lado da bola, pernas juntas atrás
        legs = [
            { hip: [-2.6, -20], knee: [-5.5, -12.5], foot: [-8, -5], far: true },
            { hip: [2.6, -20], knee: [-1, -12], foot: [-4.5, -3], far: false },
        ];
        arms = [
            { sh: [-hw, -36], el: [hw + 2, -39], hand: [hw + 8.5, -41], far: true },
            { sh: [hw, -36], el: [hw + 5, -37.5], hand: [hw + 10.5, -38.5], far: false },
        ];
    } else if (pose === 'card') {
        // juiz aplicando cartão: braço direito erguido
        legs = [
            { hip: [-2.6, -21], knee: [-3.2, -11.5], foot: [-3.9, -1.2], far: true },
            { hip: [2.6, -21], knee: [3.2, -11.5], foot: [3.9, -1.2], far: false },
        ];
        arms = [
            { sh: [-hw, -36], el: [-hw - 1.7, -29], hand: [-hw - 0.7, -22], far: true },
            { sh: [hw, -36], el: [hw + 2.6, -42], hand: [hw + 3.4, -48.5], far: false },
        ];
    } else {
        const idle = Math.sin(phase) * 0.25;
        legs = [
            { hip: [-2.6, -21], knee: [-3.2, -11.5], foot: [-3.9, -1.2], far: true },
            { hip: [2.6, -21], knee: [3.2, -11.5], foot: [3.9, -1.2], far: false },
        ];
        arms = [
            { sh: [-hw, -36], el: [-hw - 1.7, -29], hand: [-hw - 0.7, -22 + idle], far: true },
            { sh: [hw, -36], el: [hw + 1.7, -29], hand: [hw + 0.7, -22 - idle], far: false },
        ];
    }
    if (view === 'side') { legs[0].hip[0] *= 0.4; legs[1].hip[0] *= 0.4; }

    const drawLeg = (leg) => {
        const sk = leg.far ? dark(skin, 22) : skin;
        const so = leg.far ? dark(kit.sock, 26) : kit.sock;
        limb([leg.hip, leg.knee], 4.4, sk);                                   // coxa (pele)
        limb([leg.knee, [leg.foot[0], leg.foot[1] - 1.6]], 3.7, so);          // meião
        rect(leg.knee[0] - 1.9, leg.knee[1] - 0.8, 3.8, 1.5, kit.trim);      // faixa do meião
        // chuteira: bloco escuro com ponta na direção do pé
        const fx = leg.foot[0], fy = leg.foot[1];
        const toe = pose === 'kick' && !leg.far ? 3.4 : 2.6;
        poly([[fx - 1.9, fy - 2.2], [fx + toe, fy - 1.7], [fx + toe + 0.5, fy - 0.2], [fx - 1.9, fy - 0.2]], '#16120e');
        rect(fx - 1.9, fy - 2.2, 3.8, 0.8, '#3a332a');
    };
    const drawArm = (arm) => {
        const sk = arm.far ? dark(skin, 22) : skin;
        const sl = arm.far ? dark(kit.shirt, 26) : kit.shirt;
        const mid = [(arm.sh[0] + arm.el[0]) / 2, (arm.sh[1] + arm.el[1]) / 2];
        limb([arm.sh, mid], 4.1, sl);                                         // manga
        if (o.longSleeve) {
            limb([mid, arm.el, arm.hand], 3.4, sl);                           // manga comprida (goleiro)
        } else {
            limb([mid, arm.el, arm.hand], 3.0, sk);                           // antebraço + mão
        }
        if (o.gloves) {                                                       // luva do goleiro
            ctx.fillStyle = arm.far ? '#d8d8d8' : '#f4f4f4';
            ctx.beginPath(); ctx.ellipse(arm.hand[0], arm.hand[1], 2.3, 2.7, 0, 0, Math.PI * 2); ctx.fill();
            ctx.strokeStyle = OUT; ctx.lineWidth = 0.45; ctx.stroke();
            rect(arm.hand[0] - 1.8, arm.hand[1] - 3.4, 3.6, 1.2, kit.trim);   // punho da luva
        }
    };

    // sombra oval nos pés
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.beginPath(); ctx.ellipse(0, pose === 'goalSlide' ? -11.0 : -0.4, pose === 'goalSlide' ? 11 : 8.5, 2.4, 0, 0, Math.PI * 2); ctx.fill();

    drawArm(arms[0]);
    drawLeg(legs[0]);
    drawLeg(legs[1]);

    // ---- calção curto ----
    const swHalf = hw - 0.7;
    poly([
        [-swHalf, -25.5], [swHalf, -25.5], [swHalf + 0.5, -19.2], [2.4, -19.2],
        [0, -21.8], [-2.4, -19.2], [-swHalf - 0.5, -19.2],
    ], kit.shorts);
    poly([[swHalf - 1.4, -25.5], [swHalf, -25.5], [swHalf + 0.5, -19.2], [swHalf - 1, -19.2]], dark(kit.shorts, 20), false);
    rect(-swHalf, -25.5, swHalf * 2, 1.1, kit.trim);

    // ---- tronco / camisa ----
    const torso = [
        [-hw + lean, -37.5], [hw + lean, -37.5],
        [hw - 1.3, -24.5], [-hw + 1.3, -24.5],
    ];
    ctx.save();
    ctx.beginPath();
    torso.forEach((p, i) => i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]));
    ctx.closePath(); ctx.clip();
    if (kit.pattern === 'hoops') {
        // listras horizontais largas, leitura clássica do uniforme listrado
        for (let i = 0, yy = -38; yy < -24; i++, yy += 3.25) {
            rect(-hw - 2, yy, hw * 2 + 4, 3.25, i % 2 ? kit.shirt2 : kit.shirt);
        }
    } else if (kit.pattern === 'stripes') {
        // listras verticais largas
        for (let i = 0, xx = -hw - 2; xx < hw + 2; i++, xx += 3.4) {
            rect(xx, -38, 3.4, 14, i % 2 ? kit.shirt2 : kit.shirt);
        }
    } else if (kit.pattern === 'sash') {
        rect(-hw - 2, -38, hw * 2 + 4, 14, kit.shirt);
        // faixa diagonal do ombro ao quadril
        poly([[-hw - 2, -38], [-hw + 3.2, -38], [hw + 2, -27.5], [hw + 2, -24.5], [hw - 3.2, -24.5], [-hw - 2, -35]], kit.shirt2, false);
    } else if (kit.pattern === 'referee') {
        rect(-hw - 2, -38, hw * 2 + 4, 14, kit.shirt);
        rect(-hw - 2, -33.2, hw * 2 + 4, 2.4, kit.trim);                      // faixa do árbitro
        rect(hw - 4.6, -36.8, 2.6, 3.2, '#ffffff');                           // escudo
        rect(hw - 4, -36.2, 1.4, 2, '#c40000');
    } else {
        rect(-hw - 2, -38, hw * 2 + 4, 14, kit.shirt);
        rect(-hw - 2, -38, 2.6, 14, light(kit.shirt, 14));
    }
    rect(hw - 3.4 + lean * 0.4, -38, 3.6, 14, 'rgba(0,0,0,0.20)');           // sombra lateral
    rect(-hw - 2, -26.2, hw * 2 + 4, 1.7, 'rgba(0,0,0,0.16)');
    ctx.restore();
    poly(torso, 'rgba(0,0,0,0)');
    // gola
    if (view === 'front' || view === 'diagFront') {
        poly([[lean - 2.4, -37.5], [lean + 2.4, -37.5], [lean, -34.6]], kit.trim);
    } else {
        rect(lean - 2.6, -37.5, 5.2, 1.3, kit.trim);
    }
    // número nas costas / escudo e número pequeno na frente
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    if (kit.pattern !== 'referee' && (view === 'back' || view === 'diagBack')) {
        const nx = lean + (view === 'diagBack' ? -0.8 : 0);
        // Contra-espelha so o texto: o sprite inteiro e virado com
        // scale(-1,1) conforme a direcao e o numero espelhava junto
        // (15 lia como 51 espelhado). Assim o numero sempre le certo.
        ctx.save();
        ctx.translate(nx, -30.5);
        if (o.flip) ctx.scale(-1, 1);
        ctx.font = '900 12.5px Arial, sans-serif';
        ctx.lineWidth = 2.4; ctx.strokeStyle = 'rgba(0,0,0,0.85)';
        ctx.strokeText(String(number), 0, 0);
        ctx.fillStyle = '#ffffff';
        ctx.fillText(String(number), 0, 0);
        ctx.restore();
    } else if (kit.pattern !== 'referee' && (view === 'front' || view === 'diagFront')) {
        rect(lean - hw + 1.6, -35.2, 2.6, 3.2, kit.trim);                    // escudo
        rect(lean - hw + 2.2, -34.6, 1.4, 2, kit.shirt2 || kit.shirt);
    }

    drawArm(arms[1]);

    // ---- cabeça pequena (~1/6 da altura) ----
    const headW = view === 'side' ? 5.8 : (view === 'front' || view === 'back') ? 7.2 : 6.6;
    const hx = lean + (view === 'side' ? 1 : view === 'diagFront' || view === 'diagBack' ? 0.5 : 0);
    rect(hx - 1.5, -40, 3, 3.2, dark(skin, 12));                              // pescoço
    const face = [
        [hx - headW / 2, -46.5], [hx + headW / 2, -46.5],
        [hx + headW / 2 - 0.5, -40.6], [hx + 1.8, -39.2],
        [hx - 1.8, -39.2], [hx - headW / 2 + 0.5, -40.6],
    ];
    poly(face, skin);
    if (view === 'back' || view === 'diagBack') {
        // costas: cabelo cobre quase toda a cabeça, nuca de pele embaixo
        poly([
            [hx - headW / 2 - 0.3, -47.6], [hx + headW / 2 + 0.3, -47.6],
            [hx + headW / 2, -41.6], [hx - headW / 2, -41.6],
        ], hair);
        rect(hx - headW / 2 - 0.3, -47.6, headW + 0.6, 1.4, light(hair, 22));
    } else {
        // frente/lado: cabelo curto por cima e atrás, rosto visível
        poly([
            [hx - headW / 2 - 0.3, -47.6], [hx + headW / 2 + 0.3, -47.6],
            [hx + headW / 2, -44.9], [hx + 1.2, -45.7],
            [hx - 1.6, -45.2], [hx - headW / 2, -44.6],
        ], hair);
        rect(hx - headW / 2 - 0.3, -47.6, headW + 0.6, 1.3, light(hair, 22));
        if (view === 'side') {
            poly([[hx + headW / 2 - 0.4, -43.6], [hx + headW / 2 + 1.3, -42.4], [hx + headW / 2 - 0.4, -41.6]], skin); // nariz
            rect(hx + 1.1, -43.9, 1.1, 1.3, '#181008');                       // olho
            rect(hx - 2.2, -43.4, 1.2, 1.8, dark(skin, 14));                  // orelha
        } else {
            const ex = view === 'diagFront' ? 0.9 : 0;
            rect(hx - 2.1 + ex, -43.9, 1.1, 1.3, '#181008');
            rect(hx + 1 + ex, -43.9, 1.1, 1.3, '#181008');
            rect(hx - 0.9 + ex, -41.3, 1.8, 0.7, dark(skin, 30));             // boca
        }
    }
    ctx.restore();
}

// Cache de sprites do modelo 96: com 22 jogadores + juiz desenhando por
// código a cada quadro pesaria; cada combinação (uniforme, direção, pose,
// fase da corrida, número, pele/cabelo, tamanho) é renderizada uma vez num
// canvas fora da tela e depois só copiada. Limite simples de entradas.
const player96SpriteCache = new Map();
function drawPlayer96Cached(ctx, x, groundY, height, o) {
    try {
        const phaseBucket = o.pose === 'run' ? Math.round(((o.phase % (Math.PI * 2)) / (Math.PI * 2)) * 8) % 8 : 0;
        height = Math.round(height / 4) * 4; // quantiza p/ reaproveitar cache
        const key = [height, o.view, o.pose, o.flip ? 1 : 0, phaseBucket,
            o.number, o.skin, o.hair, o.longSleeve ? 1 : 0, o.gloves ? 1 : 0,
            o.kit.shirt, o.kit.shirt2, o.kit.pattern, o.kit.shorts, o.kit.sock, o.kit.trim].join('|');
        let spr = player96SpriteCache.get(key);
        if (!spr) {
            if (player96SpriteCache.size > 700) player96SpriteCache.clear();
            const SS = 2; // supersample p/ não borrar ao copiar
            const w = Math.ceil(height * 0.95), h = Math.ceil(height * 1.22);
            const c = document.createElement('canvas');
            c.width = w * SS; c.height = h * SS;
            const g = c.getContext('2d');
            g.scale(SS, SS);
            const phase = o.pose === 'run' ? phaseBucket / 8 * Math.PI * 2 : (o.phase || 0);
            drawPlayer96(g, w / 2, h - height * 0.14, height, Object.assign({}, o, { phase }));
            spr = { c, w, h };
            player96SpriteCache.set(key, spr);
        }
        ctx.drawImage(spr.c, x - spr.w / 2, groundY + height * 0.14 - spr.h, spr.w, spr.h);
    } catch (e) {
        drawPlayer96(ctx, x, groundY, height, o);
    }
}

// ------------------------------------------------------
// Desenha um "voxel" (cubo 2.5D): face principal + tira de luz no topo +
// tira de sombra na lateral direita + contorno nítido — é essa combinação
// de faces com sombreamento diferente que dá a sensação de bloco 3D em vez
// de um retângulo chapado, no estilo da referência "voxel detalhado".
function voxelBlock(ctx, x, y, w, h, color, lightPct, darkPct) {
    lightPct = lightPct == null ? 20 : lightPct;
    darkPct = darkPct == null ? 24 : darkPct;
    const topH = Math.max(1, h * 0.22);
    const sideW = Math.max(1, w * 0.26);

    ctx.fillStyle = color;
    ctx.fillRect(x, y, w, h);

    ctx.fillStyle = shadeColor(color, lightPct);
    ctx.fillRect(x, y, w, topH);

    ctx.fillStyle = shadeColor(color, -darkPct);
    ctx.fillRect(x + w - sideW, y + topH, sideW, h - topH);

    ctx.strokeStyle = 'rgba(0,0,0,0.45)';
    ctx.lineWidth = 1;
    ctx.strokeRect(x + 0.5, y + 0.5, Math.max(0, w - 1), Math.max(0, h - 1));
}

function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
}
function shadeColor(hex, percent) {
    const n = parseInt(hex.replace('#', ''), 16);
    let r = (n >> 16) + Math.round(2.55 * percent);
    let g = ((n >> 8) & 0xff) + Math.round(2.55 * percent);
    let b = (n & 0xff) + Math.round(2.55 * percent);
    r = clamp(r, 0, 255); g = clamp(g, 0, 255); b = clamp(b, 0, 255);
    return `rgb(${r},${g},${b})`;
}
