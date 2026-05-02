const canvas = document.getElementById("game");
const context = canvas.getContext("2d");
const scoreElement = document.getElementById("score");
const bestScoreElement = document.getElementById("best-score");
const historyListElement = document.getElementById("history-list");
const startButton = document.getElementById("start-button");
const statusMessage = document.getElementById("status-message");

const cellSize = 20;
const cells = canvas.width / cellSize;

let snake = [];
let direction = { x: 1, y: 0 };
let pendingDirection = { x: 1, y: 0 };
let food = { x: 10, y: 10 };
let score = 0;
let gameLoopId = null;
let gameStartedAt = null;
let isRunning = false;

function randomGridPosition() {
  return {
    x: Math.floor(Math.random() * cells),
    y: Math.floor(Math.random() * cells)
  };
}

function placeFood() {
  let nextFood = randomGridPosition();
  while (snake.some((segment) => segment.x === nextFood.x && segment.y === nextFood.y)) {
    nextFood = randomGridPosition();
  }
  food = nextFood;
}

function resetGame() {
  snake = [
    { x: 8, y: 10 },
    { x: 7, y: 10 },
    { x: 6, y: 10 }
  ];
  direction = { x: 1, y: 0 };
  pendingDirection = { x: 1, y: 0 };
  score = 0;
  scoreElement.textContent = "0";
  gameStartedAt = Date.now();
  placeFood();
  draw();
}

function drawCell(x, y, color, radius = 5) {
  context.fillStyle = color;
  context.beginPath();
  context.roundRect(x * cellSize + 2, y * cellSize + 2, cellSize - 4, cellSize - 4, radius);
  context.fill();
}

function draw() {
  context.clearRect(0, 0, canvas.width, canvas.height);

  drawCell(food.x, food.y, "#fb7185", 999);
  snake.forEach((segment, index) => {
    drawCell(segment.x, segment.y, index === 0 ? "#93c5fd" : "#5eead4", 6);
  });
}

function setStatus(message, isError = false) {
  statusMessage.textContent = message;
  statusMessage.style.color = isError ? "#fda4af" : "";
}

function updateScore(nextScore) {
  score = nextScore;
  scoreElement.textContent = String(score);
}

function step() {
  direction = pendingDirection;

  const head = {
    x: snake[0].x + direction.x,
    y: snake[0].y + direction.y
  };

  const hitWall = head.x < 0 || head.x >= cells || head.y < 0 || head.y >= cells;
  const hitSelf = snake.some((segment) => segment.x === head.x && segment.y === head.y);

  if (hitWall || hitSelf) {
    finishGame();
    return;
  }

  snake.unshift(head);

  if (head.x === food.x && head.y === food.y) {
    updateScore(score + 10);
    placeFood();
  } else {
    snake.pop();
  }

  draw();
}

async function fetchScores() {
  const response = await fetch("/api/scores");
  if (!response.ok) {
    throw new Error("Could not load saved scores.");
  }
  return response.json();
}

async function saveScore() {
  const durationMs = gameStartedAt ? Date.now() - gameStartedAt : 0;
  const response = await fetch("/api/scores", {
    method: "POST",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      score,
      durationMs
    })
  });

  if (!response.ok) {
    throw new Error("Could not save the score.");
  }

  return response.json();
}

function formatDuration(durationMs) {
  const totalSeconds = Math.max(0, Math.floor(durationMs / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}m ${String(seconds).padStart(2, "0")}s`;
}

function renderHistory(data) {
  bestScoreElement.textContent = String(data.bestScore || 0);

  if (!data.games || data.games.length === 0) {
    historyListElement.innerHTML = '<div class="empty-state">No saved matches yet. Play one round to create your history.</div>';
    return;
  }

  historyListElement.innerHTML = data.games
    .map((game) => {
      const playedAt = new Date(game.playedAt).toLocaleString();
      return `
        <article class="history-item">
          <strong>${game.score}</strong>
          <span>Played: ${playedAt}</span>
          <span>Duration: ${formatDuration(game.durationMs || 0)}</span>
        </article>
      `;
    })
    .join("");
}

async function loadHistory() {
  try {
    const data = await fetchScores();
    renderHistory(data);
  } catch (error) {
    historyListElement.innerHTML = '<div class="empty-state">Saved matches could not be loaded right now.</div>';
  }
}

async function finishGame() {
  clearInterval(gameLoopId);
  gameLoopId = null;
  isRunning = false;

  try {
    const updatedScores = await saveScore();
    renderHistory(updatedScores);
    setStatus(`Game over. Your score of ${score} was saved on the server.`);
  } catch (error) {
    setStatus("Game over. The match ended, but saving failed.", true);
  }
}

function startGame() {
  if (isRunning) {
    return;
  }

  resetGame();
  isRunning = true;
  setStatus("Game is live. Collect food and avoid walls or yourself.");
  gameLoopId = setInterval(step, 140);
}

document.addEventListener("keydown", (event) => {
  const key = event.key.toLowerCase();
  const nextDirections = {
    arrowup: { x: 0, y: -1 },
    w: { x: 0, y: -1 },
    arrowdown: { x: 0, y: 1 },
    s: { x: 0, y: 1 },
    arrowleft: { x: -1, y: 0 },
    a: { x: -1, y: 0 },
    arrowright: { x: 1, y: 0 },
    d: { x: 1, y: 0 }
  };

  const nextDirection = nextDirections[key];
  if (!nextDirection) {
    return;
  }

  const isReverse =
    nextDirection.x === -direction.x &&
    nextDirection.y === -direction.y;

  if (!isReverse) {
    pendingDirection = nextDirection;
  }

  if (!isRunning && (key.startsWith("arrow") || ["w", "a", "s", "d"].includes(key))) {
    startGame();
  }
});

startButton.addEventListener("click", startGame);

resetGame();
loadHistory();
