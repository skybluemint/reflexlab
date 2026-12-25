(() => {
  'use strict';

  const STORAGE_KEY = 'reflexlab.records.v1';
  const ROUND_MS = 30_000;
  const element = (id) => document.getElementById(id);
  const number = new Intl.NumberFormat();
  const isCount = (value) => Number.isSafeInteger(value) && value >= 0;
  const count = (value) => isCount(value) ? value : 0;
  const score = (value) => isCount(value) ? value : null;
  let storageAvailable = true;

  function loadRecords() {
    let saved;
    try {
      saved = localStorage.getItem(STORAGE_KEY);
    } catch {
      storageAvailable = false;
    }

    let data;
    try {
      data = JSON.parse(saved ?? 'null') ?? {};
    } catch {
      data = {};
    }

    const recent = Array.isArray(data.reactionRecent)
      ? data.reactionRecent.filter((value) => value === null || isCount(value)).slice(0, 5)
      : [];

    return {
      reactionBest: score(data.reactionBest),
      reactionLatest: score(data.reactionLatest),
      reactionAttempts: Math.max(count(data.reactionAttempts), recent.length),
      reactionRecent: recent,
      circleBest: score(data.circleBest),
      circleLatest: score(data.circleLatest),
      circleTotal: count(data.circleTotal),
      circleAttempts: count(data.circleAttempts),
    };
  }

  const records = loadRecords();
  const statNodes = new Map();
  for (const node of document.querySelectorAll('[data-stat]')) {
    const key = node.dataset.stat;
    if (!statNodes.has(key)) statNodes.set(key, []);
    statNodes.get(key).push(node);
  }

  function setStat(key, value, unit = '') {
    const text = value === null ? '—' : `${number.format(value)}${unit}`;
    for (const node of statNodes.get(key)) node.textContent = text;
  }

  function renderRecords() {
    setStat('reaction-best', records.reactionBest, ' ms');
    setStat('reaction-latest', records.reactionLatest, ' ms');
    setStat('reaction-attempts', records.reactionAttempts);
    setStat('circle-best', records.circleBest);
    setStat('circle-latest', records.circleLatest);
    setStat('circle-total', records.circleTotal);
    setStat('circle-attempts', records.circleAttempts);
    setStat('attempts', records.reactionAttempts + records.circleAttempts);
  }

  function renderStorageStatus() {
    for (const note of document.querySelectorAll('[data-storage-note]')) {
      note.textContent = storageAvailable ? 'SAVED IN THIS BROWSER' : 'BROWSER STORAGE UNAVAILABLE';
    }
  }

  function persistRecords() {
    if (!storageAvailable) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(records));
    } catch {
      storageAvailable = false;
      renderStorageStatus();
    }
  }

  function renderHistory() {
    const history = element('reaction-history');
    const items = records.reactionRecent.map((value, index) => {
      const item = document.createElement('li');
      const label = document.createElement('span');
      const result = document.createElement('strong');
      const attempt = records.reactionAttempts - index;

      item.value = attempt;
      label.textContent = `Attempt ${number.format(attempt)}`;
      result.textContent = value === null ? 'False start' : `${number.format(value)} ms`;
      item.classList.toggle('false-start', value === null);
      item.append(label, result);
      return item;
    });

    if (!items.length) {
      const empty = document.createElement('li');
      empty.className = 'empty-attempt';
      empty.textContent = 'No attempts yet.';
      items.push(empty);
    }
    history.replaceChildren(...items);
  }

  const reactionPad = element('reaction-pad');
  const reactionStart = element('reaction-start');
  const reactionRestart = element('reaction-restart');
  const reactionMessage = element('reaction-message');
  const reactionHint = element('reaction-hint');
  const reactionStatus = element('reaction-status');
  let reactionState = 'idle';
  let reactionTimer = null;
  let reactionFrame = null;
  let signalAt = 0;

  function clearReactionSignal() {
    clearTimeout(reactionTimer);
    if (reactionFrame !== null) cancelAnimationFrame(reactionFrame);
    reactionTimer = null;
    reactionFrame = null;
  }

  function setReactionState(state, message, hint, announcement = message) {
    reactionState = state;
    reactionPad.dataset.state = state;
    reactionMessage.textContent = message;
    reactionHint.textContent = hint;
    reactionStatus.textContent = announcement;
    reactionStart.disabled = state === 'waiting' || state === 'ready';
    reactionStart.querySelector('span').textContent = state === 'early' || state === 'result' ? 'Try again' : 'Start test';
    reactionRestart.disabled = state === 'idle';
  }

  function resetReaction() {
    clearReactionSignal();
    setReactionState('idle', 'Ready to test?', 'Start when you’re ready.', '');
  }

  function startReaction() {
    clearReactionSignal();
    setReactionState('waiting', 'Wait for green…', 'Click only when the panel says “CLICK NOW!”');
    reactionPad.focus({ preventScroll: true });
    reactionTimer = setTimeout(() => {
      reactionTimer = null;
      reactionFrame = requestAnimationFrame(() => {
        reactionFrame = null;
        if (reactionState !== 'waiting') return;
        signalAt = performance.now();
        setReactionState('ready', 'CLICK NOW!', 'Click, tap, or press Space or Enter.');
      });
    }, 2_000 + Math.random() * 3_000);
  }

  function finishReaction(value) {
    clearReactionSignal();
    records.reactionAttempts += 1;
    records.reactionRecent = [value, ...records.reactionRecent].slice(0, 5);

    if (value === null) {
      setReactionState('early', 'Too soon!', 'False start. Wait for “CLICK NOW!”', 'False start. Wait for the click now signal.');
    } else {
      const isBest = records.reactionBest === null || value < records.reactionBest;
      records.reactionLatest = value;
      if (isBest) records.reactionBest = value;
      const result = `${number.format(value)} ms`;
      const hint = isBest ? 'New personal best!' : 'Reaction recorded. Try again to beat your best.';
      setReactionState('result', result, hint, `${number.format(value)} milliseconds. ${hint}`);
    }

    renderRecords();
    renderHistory();
    persistRecords();
  }

  reactionStart.addEventListener('click', startReaction);
  reactionRestart.addEventListener('click', startReaction);
  reactionPad.addEventListener('click', (event) => {
    if (reactionState === 'waiting') {
      finishReaction(null);
    } else if (reactionState === 'ready') {
      finishReaction(Math.max(0, Math.round(performance.now() - signalAt)));
    } else if (event.detail <= 1) {
      startReaction();
    }
  });

  const circleTarget = element('circle-target');
  const circleArena = element('circle-arena');
  const circleStart = element('circle-start');
  const circleRestart = element('circle-restart');
  const circlePrompt = element('circle-prompt');
  const circleTime = element('circle-time');
  const circleScore = element('circle-score');
  const circleProgress = element('circle-progress');
  const circleStatus = element('circle-status');
  let circleTimer = null;
  let circleRunning = false;
  let circleDeadline = 0;
  let roundScore = 0;
  let displayedSeconds = 30;
  let lastTarget = null;

  function positionTarget() {
    const size = circleTarget.offsetWidth;
    const gap = Number.parseFloat(getComputedStyle(circleArena).getPropertyValue('--target-gap'));
    const width = Math.max(0, circleArena.clientWidth - size - 2 * gap);
    const height = Math.max(0, circleArena.clientHeight - size - 2 * gap);
    let position;
    let furthest = -1;

    for (let sample = 0; sample < 12; sample += 1) {
      const next = { x: Math.random(), y: Math.random() };
      if (!lastTarget) {
        position = next;
        break;
      }
      const distance = Math.hypot((next.x - lastTarget.x) * width, (next.y - lastTarget.y) * height);
      if (distance > furthest) {
        position = next;
        furthest = distance;
      }
      if (distance >= size) break;
    }

    circleTarget.style.setProperty('--target-x', position.x);
    circleTarget.style.setProperty('--target-y', position.y);
    lastTarget = position;
  }

  function setSeconds(seconds) {
    if (displayedSeconds === seconds) return;
    displayedSeconds = seconds;
    circleTime.textContent = `${seconds} s`;
    circleProgress.style.transform = `scaleX(${seconds / (ROUND_MS / 1000)})`;
  }

  function showCirclePrompt(title, hint) {
    element('circle-message').textContent = title;
    element('circle-hint').textContent = hint;
    circlePrompt.hidden = false;
  }

  function stopCircleClock() {
    clearInterval(circleTimer);
    circleTimer = null;
    circleRunning = false;
    circleTarget.hidden = true;
    circleStart.disabled = false;
  }

  function resetCircle() {
    stopCircleClock();
    circleArena.dataset.state = 'idle';
    roundScore = 0;
    lastTarget = null;
    circleScore.textContent = '0';
    setSeconds(ROUND_MS / 1000);
    showCirclePrompt('Ready for a round?', 'One target at a time. You have 30 seconds.');
    circleStatus.textContent = '';
    circleStart.querySelector('span').textContent = 'Start challenge';
    circleRestart.disabled = true;
  }

  function startCircle() {
    stopCircleClock();
    circleArena.dataset.state = 'active';
    roundScore = 0;
    lastTarget = null;
    circleScore.textContent = '0';
    setSeconds(ROUND_MS / 1000);
    circlePrompt.hidden = true;
    circleTarget.hidden = false;
    circleStart.disabled = true;
    circleRestart.disabled = false;
    positionTarget();
    circleTarget.focus({ preventScroll: true });
    circleDeadline = performance.now() + ROUND_MS;
    circleRunning = true;
    circleStatus.textContent = 'Round started. Hit the active circle.';
    circleTimer = setInterval(updateCircleClock, 80);
  }

  function finishCircle() {
    if (!circleRunning) return;
    const focusWasOnTarget = document.activeElement === circleTarget;
    stopCircleClock();
    circleArena.dataset.state = 'finished';
    setSeconds(0);
    records.circleAttempts += 1;
    records.circleLatest = roundScore;
    const isBest = records.circleBest === null || roundScore > records.circleBest;
    if (isBest) records.circleBest = roundScore;

    const result = `${number.format(roundScore)} ${roundScore === 1 ? 'hit' : 'hits'}`;
    const hint = isBest ? 'New personal best!' : 'Play again to beat your best.';
    showCirclePrompt(result, `Time’s up. ${hint}`);
    circleStatus.textContent = `Time’s up. ${result}. ${hint}`;
    circleStart.querySelector('span').textContent = 'Play again';
    if (focusWasOnTarget) circleStart.focus({ preventScroll: true });
    renderRecords();
    persistRecords();
  }

  function updateCircleClock() {
    if (!circleRunning) return;
    const remaining = circleDeadline - performance.now();
    if (remaining <= 0) {
      finishCircle();
    } else {
      setSeconds(Math.ceil(remaining / 1000));
    }
  }

  circleStart.addEventListener('click', startCircle);
  circleRestart.addEventListener('click', () => {
    updateCircleClock();
    startCircle();
  });
  circleTarget.addEventListener('click', () => {
    updateCircleClock();
    if (!circleRunning) return;
    roundScore += 1;
    records.circleTotal += 1;
    circleScore.textContent = number.format(roundScore);
    positionTarget();
    setStat('circle-total', records.circleTotal);
    persistRecords();
  });

  const views = new Map(Array.from(document.querySelectorAll('.view'), (view) => [view.id, view]));
  const navLinks = document.querySelectorAll('.site-nav a');
  let currentView;

  function route(moveFocus = false) {
    const destination = location.hash.slice(1);
    const nextView = views.has(destination) ? destination : 'home';
    if (nextView === currentView) return;

    if (currentView === 'reaction') resetReaction();
    if (currentView === 'circle') {
      updateCircleClock();
      resetCircle();
    }
    currentView = nextView;

    for (const [id, view] of views) view.hidden = id !== nextView;
    for (const link of navLinks) {
      if (link.hash === `#${nextView}`) {
        link.setAttribute('aria-current', 'page');
      } else {
        link.removeAttribute('aria-current');
      }
    }

    if (moveFocus) {
      views.get(nextView).querySelector('h1').focus({ preventScroll: true });
      window.scrollTo(0, 0);
    }
  }

  const main = element('content');
  document.querySelector('.skip-link').addEventListener('click', (event) => {
    event.preventDefault();
    main.focus({ preventScroll: true });
    main.scrollIntoView();
  });
  main.addEventListener('keydown', (event) => {
    if (event.repeat && (event.key === 'Enter' || event.key === ' ') && event.target.closest('button')) {
      event.preventDefault();
    }
  });

  window.addEventListener('hashchange', () => route(true));
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && (reactionState === 'waiting' || reactionState === 'ready')) {
      resetReaction();
      setReactionState('idle', 'Attempt canceled', 'Start again when you’re ready.');
    }
    if (!document.hidden) updateCircleClock();
  });

  renderRecords();
  renderHistory();
  renderStorageStatus();
  route();
})();
