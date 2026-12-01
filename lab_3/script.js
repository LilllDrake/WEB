"use strict";

const SIZE = 4;
const GAME_KEY = "web-lab3-game";
const LEADERS_KEY = "web-lab3-leaders";
const MOVE_TIME = 160;

let board = [];
let score = 0;
let previousState = null;
let gameOver = false;
let resultSaved = false;
let isAnimating = false;

const grid = document.getElementById("grid");
const tiles = document.getElementById("tiles");
const scoreElement = document.getElementById("score");
const undoButton = document.getElementById("undo-button");
const mobileControls = document.getElementById("mobile-controls");
const gameOverDialog = document.getElementById("game-over-dialog");
const leadersDialog = document.getElementById("leaders-dialog");
const resultForm = document.getElementById("result-form");
const playerName = document.getElementById("player-name");

// Часть 1. Создание сетки и отображение поля
function createGrid() {
  for (let i = 0; i < SIZE * SIZE; i++) {
    const cell = document.createElement("div");
    cell.className = "cell";
    grid.appendChild(cell);
  }
}

function renderBoard(mergedCells = [], newCell = null) {
  tiles.replaceChildren();

  for (let row = 0; row < SIZE; row++) {
    for (let col = 0; col < SIZE; col++) {
      const value = board[row][col];
      if (value === 0) continue;

      const tile = document.createElement("div");
      tile.className = "tile";
      tile.textContent = value;
      tile.dataset.row = row;
      tile.dataset.col = col;
      tile.style.setProperty("--row", row);
      tile.style.setProperty("--col", col);

      // Для каждой степени двойки рассчитывается собственный цвет.
      const power = Math.log2(value);
      tile.style.backgroundColor = `hsl(${(190 + power * 31) % 360}, 58%, ${Math.max(34, 86 - power * 5)}%)`;
      tile.style.color = power >= 5 ? "#ffffff" : "#233344";
      if (value >= 1024) tile.classList.add("small-number");

      const index = row * SIZE + col;
      if (mergedCells.includes(index)) tile.classList.add("merged");
      if (newCell === index) tile.classList.add("new");
      tiles.appendChild(tile);
    }
  }

  scoreElement.textContent = score;
  updateControls();
}

function updateControls() {
  const dialogOpen = gameOverDialog.open || leadersDialog.open;
  mobileControls.hidden = gameOver || dialogOpen;
  undoButton.disabled = !previousState || gameOver || isAnimating || dialogOpen;
  document.getElementById("restart-button").disabled = isAnimating;
}

// Часть 2. Движения, цепное слияние и подсчет очков
function mergeLine(line) {
  const groups = [];
  let gainedScore = 0;

  for (let index = 0; index < SIZE; index++) {
    if (line[index] === 0) continue;

    // sources нужны для анимации исходных плиток.
    groups.push({ value: line[index], sources: [index] });

    // По условию результат слияния может объединиться еще раз за этот ход.
    while (groups.length >= 2 &&
      groups[groups.length - 1].value === groups[groups.length - 2].value) {
      const last = groups.pop();
      const before = groups.pop();
      const newValue = before.value + last.value;
      gainedScore += newValue;
      groups.push({ value: newValue, sources: before.sources.concat(last.sources) });
    }
  }

  return { groups, gainedScore };
}

// Любое направление превращаем в четыре линии, считая от стороны движения.
function getLineCells(lineIndex, direction) {
  const cells = [];
  for (let index = 0; index < SIZE; index++) {
    if (direction === "left") cells.push({ row: lineIndex, col: index });
    if (direction === "right") cells.push({ row: lineIndex, col: SIZE - 1 - index });
    if (direction === "up") cells.push({ row: index, col: lineIndex });
    if (direction === "down") cells.push({ row: SIZE - 1 - index, col: lineIndex });
  }
  return cells;
}

function calculateMove(direction) {
  const nextBoard = Array.from({ length: SIZE }, () => Array(SIZE).fill(0));
  const movements = [];
  const mergedCells = [];
  let gainedScore = 0;

  for (let lineIndex = 0; lineIndex < SIZE; lineIndex++) {
    const cells = getLineCells(lineIndex, direction);
    const line = cells.map(cell => board[cell.row][cell.col]);
    const result = mergeLine(line);
    gainedScore += result.gainedScore;

    result.groups.forEach((group, index) => {
      const target = cells[index];
      nextBoard[target.row][target.col] = group.value;
      if (group.sources.length > 1) mergedCells.push(target.row * SIZE + target.col);

      group.sources.forEach(sourceIndex => {
        movements.push({ from: cells[sourceIndex], to: target });
      });
    });
  }

  const changed = JSON.stringify(board) !== JSON.stringify(nextBoard);
  return { nextBoard, gainedScore, movements, mergedCells, changed };
}

function addRandomTile() {
  const emptyCells = [];
  for (let row = 0; row < SIZE; row++) {
    for (let col = 0; col < SIZE; col++) {
      if (board[row][col] === 0) emptyCells.push({ row, col });
    }
  }
  if (emptyCells.length === 0) return null;

  const cell = emptyCells[Math.floor(Math.random() * emptyCells.length)];
  board[cell.row][cell.col] = Math.random() < 0.9 ? 2 : 4;
  return cell.row * SIZE + cell.col;
}

function move(direction) {
  if (gameOver || isAnimating || gameOverDialog.open || leadersDialog.open) return;

  const result = calculateMove(direction);
  if (!result.changed) return;

  previousState = { board: board.map(row => row.slice()), score };
  board = result.nextBoard;
  score += result.gainedScore;
  const newCell = addRandomTile();
  gameOver = !canMove();
  resultSaved = false;
  // Сохраняем сразу, чтобы перезагрузка во время анимации не теряла ход.
  saveGame();

  isAnimating = true;
  updateControls();
  animateMove(result.movements);

  window.setTimeout(() => {
    isAnimating = false;
    renderBoard(result.mergedCells, newCell);
    if (gameOver) showGameOver();
  }, MOVE_TIME + 30);
}

// Часть 5. Плавное перемещение существующих DOM-элементов
function animateMove(movements) {
  // Чтение размеров фиксирует исходное положение перед изменением transform.
  tiles.getBoundingClientRect();
  movements.forEach(movement => {
    const tile = tiles.querySelector(`[data-row="${movement.from.row}"][data-col="${movement.from.col}"]`);
    const fromCell = grid.children[movement.from.row * SIZE + movement.from.col];
    const toCell = grid.children[movement.to.row * SIZE + movement.to.col];
    const x = toCell.offsetLeft - fromCell.offsetLeft;
    const y = toCell.offsetTop - fromCell.offsetTop;
    tile.classList.remove("new", "merged");
    tile.style.transform = `translate(${x}px, ${y}px)`;
  });
}

// Часть 3. Проверка окончания игры, перезапуск и отмена хода
function canMove() {
  for (let row = 0; row < SIZE; row++) {
    for (let col = 0; col < SIZE; col++) {
      if (board[row][col] === 0) return true;
      if (col < SIZE - 1 && board[row][col] === board[row][col + 1]) return true;
      if (row < SIZE - 1 && board[row][col] === board[row + 1][col]) return true;
    }
  }
  return false;
}

function startNewGame() {
  if (isAnimating) return;
  gameOverDialog.close();
  leadersDialog.close();
  board = Array.from({ length: SIZE }, () => Array(SIZE).fill(0));
  score = 0;
  previousState = null;
  gameOver = false;
  resultSaved = false;
  playerName.value = "";
  addRandomTile();
  addRandomTile();
  saveGame();
  renderBoard();
}

function undoMove() {
  if (!previousState || gameOver || isAnimating || leadersDialog.open) return;
  board = previousState.board.map(row => row.slice());
  score = previousState.score;
  previousState = null;
  saveGame();
  renderBoard();
}

function showGameOver() {
  document.getElementById("final-score").textContent = score;
  document.getElementById("game-over-message").textContent = resultSaved
    ? "Ваш рекорд сохранен" : "Возможных ходов больше нет.";
  resultForm.hidden = resultSaved;
  gameOverDialog.showModal();
  updateControls();
}

// Часть 4. localStorage, восстановление игры и таблица рекордов
function showStorageMessage() {
  const message = document.getElementById("storage-message");
  message.textContent = "Сохранение в браузере недоступно. Проверьте настройки хранения данных сайта.";
  message.hidden = false;
}

function saveGame() {
  try {
    const state = { board, score, previousState, gameOver, resultSaved };
    localStorage.setItem(GAME_KEY, JSON.stringify(state));
  } catch (error) {
    showStorageMessage();
  }
}

function isValidState(state) {
  return state && Number.isSafeInteger(state.score) && state.score >= 0 &&
    Array.isArray(state.board) && state.board.length === SIZE &&
    state.board.every(row => Array.isArray(row) && row.length === SIZE &&
      row.every(value => Number.isSafeInteger(value) && value >= 0 &&
        (value === 0 || (value >= 2 && Number.isInteger(Math.log2(value))))));
}

function loadGame() {
  try {
    const state = JSON.parse(localStorage.getItem(GAME_KEY));
    if (!isValidState(state)) return false;
    board = state.board;
    score = state.score;
    previousState = isValidState(state.previousState) ? state.previousState : null;
    gameOver = !canMove();
    resultSaved = gameOver && state.resultSaved === true;
    return true;
  } catch (error) {
    showStorageMessage();
    return false;
  }
}

function loadLeaders() {
  try {
    const leaders = JSON.parse(localStorage.getItem(LEADERS_KEY)) || [];
    if (!Array.isArray(leaders)) return [];
    return leaders.filter(record => record && typeof record.name === "string" &&
      Number.isSafeInteger(record.score) && record.score >= 0 &&
      typeof record.date === "string" && Number.isFinite(Date.parse(record.date)))
      .sort((a, b) => b.score - a.score).slice(0, 10);
  } catch (error) {
    showStorageMessage();
    return [];
  }
}

function saveResult(event) {
  event.preventDefault();
  if (!gameOver || resultSaved) return;
  const name = playerName.value.trim();
  if (name.length === 0) {
    playerName.setCustomValidity("Введите имя игрока.");
    playerName.reportValidity();
    return;
  }

  const leaders = loadLeaders();
  leaders.push({ name, score, date: new Date().toISOString() });
  leaders.sort((a, b) => b.score - a.score);

  try {
    localStorage.setItem(LEADERS_KEY, JSON.stringify(leaders.slice(0, 10)));
    resultSaved = true;
    saveGame();
    resultForm.hidden = true;
    document.getElementById("game-over-message").textContent = "Ваш рекорд сохранен";
    document.getElementById("game-over-restart").focus();
  } catch (error) {
    document.getElementById("game-over-message").textContent = "Не удалось сохранить результат. Проверьте настройки хранения данных сайта.";
  }
}

function showLeaders() {
  if (isAnimating) return;
  const leaders = loadLeaders();
  const tbody = document.getElementById("leaders-body");
  tbody.replaceChildren();

  leaders.forEach(record => {
    const row = document.createElement("tr");
    const values = [record.name, record.score, new Date(record.date).toLocaleDateString("ru-RU")];
    values.forEach(value => {
      const cell = document.createElement("td");
      cell.textContent = value;
      row.appendChild(cell);
    });
    tbody.appendChild(row);
  });

  document.getElementById("empty-leaders").hidden = leaders.length > 0;
  if (gameOverDialog.open) gameOverDialog.close();
  leadersDialog.showModal();
  updateControls();
}

function closeLeaders() {
  leadersDialog.close();
  if (gameOver) showGameOver();
  updateControls();
}

// Часть 6. Обработка клавиатуры и мобильных кнопок
document.addEventListener("keydown", event => {
  const directions = { ArrowUp: "up", ArrowRight: "right", ArrowDown: "down", ArrowLeft: "left" };
  if (!directions[event.key] || gameOverDialog.open || leadersDialog.open) return;
  event.preventDefault();
  move(directions[event.key]);
});

mobileControls.addEventListener("click", event => {
  const button = event.target.closest("button[data-direction]");
  if (button) move(button.dataset.direction);
});

document.getElementById("restart-button").addEventListener("click", startNewGame);
document.getElementById("game-over-restart").addEventListener("click", startNewGame);
undoButton.addEventListener("click", undoMove);
document.getElementById("leaders-button").addEventListener("click", showLeaders);
document.getElementById("game-over-leaders").addEventListener("click", showLeaders);
document.getElementById("close-leaders").addEventListener("click", closeLeaders);
resultForm.addEventListener("submit", saveResult);
playerName.addEventListener("input", () => playerName.setCustomValidity(""));

leadersDialog.addEventListener("cancel", event => {
  event.preventDefault();
  closeLeaders();
});
gameOverDialog.addEventListener("cancel", event => event.preventDefault());

createGrid();
if (loadGame()) {
  renderBoard();
  if (gameOver) showGameOver();
} else {
  startNewGame();
}
