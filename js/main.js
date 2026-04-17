const SAVE_KEY = "isekai_rpg_save_v1";
const STARTER_CHARACTER_IDS = ["common_warrior", "common_mage"];
const MAX_BATTLE_PARTY_SIZE = 2;
const BATTLE_POTION_MAX_USES = 2;
const BATTLE_POTION_HEAL_RATIO = 0.3;
const BATTLE_QUICK_LOG_LIMIT = 6;

const appState = {
  db: {
    characters: [],
    worlds: [],
    equipments: []
  },
  save: null,
  selectedStoryCharacterId: null,
  selectedEnhanceCharacterId: null,
  selectedBattlePrepareCharacterId: null,
  selectedBattleEnemyPreviewIndex: null,
  battlePrepareSearchKeyword: "",
  battlePrepareFilter: "all",
  selectedBattleTab: "prepare",
  notices: [],
  battleResult: null,
  battle: createEmptyBattleState()
};

document.addEventListener("DOMContentLoaded", async () => {
  bindNavigation();
  bindTopButtons();
  bindHomeJumpButtons();
  bindBattleSubtabs();
  bindBattlePrepareControls();
  
  try {
    await loadDatabase();
    initializeSave();
    bindBattleButtons();
    renderAll();
} catch (error) {
  console.error(error);
  alert("初始化失败：" + error.message);
}
});

function createEmptyBattleState() {
  return {
    active: false,
    worldId: null,
    worldName: "",
    player: null,
    partyCharacterIds: [],
    partyUnits: [],
    currentPartyIndex: 0,
    fallenCharacterIds: [],
    potionUsesRemaining: 0,
    enemies: [],
    currentEnemyIndex: 0,
    logs: []
  };
}

async function loadDatabase() {
  const [characters, worlds, equipments] = await Promise.all([
    fetchJson("./data/characters.json"),
    fetchJson("./data/worlds.json"),
    fetchJson("./data/equipments.json")
  ]);

  appState.db.characters = characters;
  appState.db.worlds = worlds;
  appState.db.equipments = equipments;
}

async function fetchJson(url) {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`读取失败: ${url}`);
  }
  return response.json();
}

function initializeSave() {
  const raw = localStorage.getItem(SAVE_KEY);

  if (raw) {
    appState.save = JSON.parse(raw);
    patchSaveData();
    return;
  }

  const starterEquipments = ["old_iron_badge", "apprentice_ring"];
  const defaultBattlePartyCharacterIds = getDefaultBattlePartyCharacterIds();

  appState.save = {
    version: 1,
    unlockedWorldIds: [],
    ownedCharacterIds: [...STARTER_CHARACTER_IDS],
    battlePartyCharacterIds: defaultBattlePartyCharacterIds,
    characterProgress: STARTER_CHARACTER_IDS.reduce((acc, id) => {
      acc[id] = createDefaultCharacterProgress(true);
      return acc;
    }, {}),
    inventoryEquipmentIds: starterEquipments,
    discoveredCharacterIds: [...STARTER_CHARACTER_IDS],
    lastSelectedBattleCharacterId: defaultBattlePartyCharacterIds[0] || STARTER_CHARACTER_IDS[0]
  };

  saveGame();
}

function patchSaveData() {
  if (!appState.save.characterProgress) {
    appState.save.characterProgress = {};
  }

  appState.save.ownedCharacterIds.forEach((id) => {
    if (!appState.save.characterProgress[id]) {
      appState.save.characterProgress[id] = createDefaultCharacterProgress(true);
    }
  });

  if (!appState.save.discoveredCharacterIds) {
    appState.save.discoveredCharacterIds = [...appState.save.ownedCharacterIds];
  }

  if (!appState.save.inventoryEquipmentIds) {
    appState.save.inventoryEquipmentIds = [];
  }

  if (!appState.save.unlockedWorldIds) {
    appState.save.unlockedWorldIds = [];
  }

  if (!Array.isArray(appState.save.battlePartyCharacterIds)) {
    if (appState.save.lastSelectedBattleCharacterId) {
      const firstId = appState.save.lastSelectedBattleCharacterId;
      const secondId = getFirstAvailableOwnedCharacterId([firstId]);

      appState.save.battlePartyCharacterIds = [firstId];
      if (secondId) {
        appState.save.battlePartyCharacterIds.push(secondId);
      }
    } else {
      appState.save.battlePartyCharacterIds = getDefaultBattlePartyCharacterIds();
    }
  }

  appState.save.battlePartyCharacterIds = appState.save.battlePartyCharacterIds
    .filter((id, index, arr) => appState.save.ownedCharacterIds.includes(id) && arr.indexOf(id) === index)
    .slice(0, MAX_BATTLE_PARTY_SIZE);

  while (appState.save.battlePartyCharacterIds.length < MAX_BATTLE_PARTY_SIZE) {
    const nextId = getFirstAvailableOwnedCharacterId(appState.save.battlePartyCharacterIds);
    if (!nextId) break;
    appState.save.battlePartyCharacterIds.push(nextId);
  }

  if (!appState.save.lastSelectedBattleCharacterId || !appState.save.ownedCharacterIds.includes(appState.save.lastSelectedBattleCharacterId)) {
    appState.save.lastSelectedBattleCharacterId =
      appState.save.battlePartyCharacterIds[0] ||
      appState.save.ownedCharacterIds[0] ||
      null;
  }

  saveGame();
}

function createDefaultCharacterProgress(unlockedFirstMeet = false) {
  return {
    level: 1,
    exp: 0,
    equippedItemId: null,
    storyFlags: {
      firstMeet: unlockedFirstMeet,
      taskDone: false,
      maxLevel: false
    },
    taskProgress: {
      battleCount: 0,
      worldWins: {},
      captureCount: 0,
      skillUseCount: 0,
      summonCount: 0,
      firstStrikeWin: 0
    }
  };
}
function getDefaultBattlePartyCharacterIds() {
  return [...STARTER_CHARACTER_IDS].slice(0, MAX_BATTLE_PARTY_SIZE);
}

function getBattlePartyCharacterIds() {
  const ids = Array.isArray(appState.save?.battlePartyCharacterIds)
    ? appState.save.battlePartyCharacterIds
    : [];

  return ids.filter((id, index) => ids.indexOf(id) === index);
}
function ensureSelectedBattlePrepareCharacterId() {
  const ownedIds = Array.isArray(appState.save?.ownedCharacterIds)
    ? appState.save.ownedCharacterIds
    : [];

  if (ownedIds.length === 0) {
    appState.selectedBattlePrepareCharacterId = null;
    return null;
  }

  if (
    appState.selectedBattlePrepareCharacterId &&
    ownedIds.includes(appState.selectedBattlePrepareCharacterId)
  ) {
    return appState.selectedBattlePrepareCharacterId;
  }

  const battlePartyIds = getBattlePartyCharacterIds();
  appState.selectedBattlePrepareCharacterId = battlePartyIds[0] || ownedIds[0];
  return appState.selectedBattlePrepareCharacterId;
}

function toggleBattlePartySelection(characterId) {
  if (appState.battle.active) {
    alert("战斗中不能调整出战队伍。");
    return;
  }

  const currentIds = getBattlePartyCharacterIds();

  if (currentIds.includes(characterId)) {
    const nextIds = currentIds.filter((id) => id !== characterId);

    if (nextIds.length === 0) {
      alert("至少保留 1 名出战角色。");
      return;
    }

    setBattlePartyCharacterIds(nextIds);
  } else {
    if (currentIds.length >= MAX_BATTLE_PARTY_SIZE) {
      alert(`出战队伍最多只能选择 ${MAX_BATTLE_PARTY_SIZE} 人。`);
      return;
    }

    setBattlePartyCharacterIds([...currentIds, characterId]);
  }

  appState.save.lastSelectedBattleCharacterId =
    getBattlePartyCharacterIds()[0] || null;

  appState.selectedBattlePrepareCharacterId = characterId;

  saveGame();
  renderAll();
}
function setBattlePartyCharacterIds(ids) {
  const nextIds = (Array.isArray(ids) ? ids : [])
    .filter((id, index, arr) => Boolean(id) && arr.indexOf(id) === index)
    .slice(0, MAX_BATTLE_PARTY_SIZE);

  appState.save.battlePartyCharacterIds = nextIds;
}

function isCharacterInBattleParty(characterId) {
  return getBattlePartyCharacterIds().includes(characterId);
}

function getFirstAvailableOwnedCharacterId(excludeIds = []) {
  return appState.save.ownedCharacterIds.find((id) => !excludeIds.includes(id)) || null;
}
function isStarterCharacter(characterId) {
  return STARTER_CHARACTER_IDS.includes(characterId);
}

function removeOwnedCharacterAfterDeath(characterId) {
  if (!characterId || isStarterCharacter(characterId)) {
    return { removed: false };
  }

  if (!appState.save.ownedCharacterIds.includes(characterId)) {
    return { removed: false };
  }

  appState.save.ownedCharacterIds = appState.save.ownedCharacterIds.filter(
    (id) => id !== characterId
  );

  delete appState.save.characterProgress[characterId];

  appState.save.battlePartyCharacterIds = getBattlePartyCharacterIds().filter(
    (id) => id !== characterId
  );

  const fallbackId =
    appState.save.battlePartyCharacterIds[0] ||
    appState.save.ownedCharacterIds[0] ||
    STARTER_CHARACTER_IDS[0] ||
    null;

  if (appState.save.lastSelectedBattleCharacterId === characterId) {
    appState.save.lastSelectedBattleCharacterId = fallbackId;
  }

  if (appState.selectedEnhanceCharacterId === characterId) {
    appState.selectedEnhanceCharacterId = fallbackId;
  }

  if (appState.selectedStoryCharacterId === characterId) {
    appState.selectedStoryCharacterId = fallbackId;
  }

  return {
    removed: true,
    fallbackId
  };
}

function handlePlayerDefeat(reasonText, options = {}) {
  const { continueEnemyTurnOnSwitch = false } = options;

  const playerId = appState.battle.player?.id;
  const playerName = appState.battle.player?.name || getCharacterName(playerId) || "角色";
  const worldName = appState.battle.worldName || "";

  markBattleCharacterAsFallen(playerId);

  const deathResult = removeOwnedCharacterAfterDeath(playerId);

  pushBattleLog("bad", reasonText);

  if (deathResult.removed) {
    pushBattleLog("warn", `${playerName} 战死并从仓库中消失了，需要重新捕获并重新练级。`);
    pushNotice(`${playerName} 已战死，已从仓库移除`, "warning");
  }

  const nextIndex = getNextAvailableBattlePartyIndex();

  if (nextIndex !== -1) {
    const nextUnit = setCurrentBattlePartyIndex(nextIndex);

    if (nextUnit) {
      pushBattleLog("warn", `${playerName} 倒下了，${nextUnit.name} 自动上场。`);
      saveGame();
      renderAll();

      if (continueEnemyTurnOnSwitch && appState.battle.active) {
        enemyTurn();
      }

      return;
    }
  }

  setBattleResult({
    title: deathResult.removed ? "角色战死" : "战斗失败",
    subtitle: deathResult.removed
      ? `${playerName} 在【${worldName}】战死，已从仓库移除`
      : `${playerName} 在【${worldName}】倒下了`,
    expGain: 0,
    leveledUp: false
  });

  appState.battle.active = false;
  saveGame();
  renderAll();
}
function saveGame() {
  localStorage.setItem(SAVE_KEY, JSON.stringify(appState.save));
}

function resetSave() {
  localStorage.removeItem(SAVE_KEY);
  appState.battle = createEmptyBattleState();
  initializeSave();
  renderAll();
}

function bindNavigation() {
  const buttons = document.querySelectorAll(".nav-button");
  const views = document.querySelectorAll(".view");

  buttons.forEach((button) => {
    button.addEventListener("click", () => {
      const viewId = button.dataset.view;
      buttons.forEach((b) => b.classList.remove("active"));
      views.forEach((view) => view.classList.remove("active"));
      button.classList.add("active");
      document.getElementById(viewId).classList.add("active");
    });
  });
}

function bindTopButtons() {
  document.getElementById("saveBtn").addEventListener("click", () => {
    saveGame();
    alert("存档已保存。");
  });

  document.getElementById("resetBtn").addEventListener("click", () => {
    const ok = confirm("确定要清空当前本地存档吗？");
    if (!ok) return;
    resetSave();
    alert("存档已重置。");
  });
}

function bindHomeJumpButtons() {
  document.querySelectorAll("[data-jump]").forEach((button) => {
    button.addEventListener("click", () => {
      const target = button.dataset.jump;
      const nav = document.querySelector(`.nav-button[data-view="${target}"]`);
      if (nav) nav.click();
    });
  });
}
function bindBattleSubtabs() {
  document.addEventListener("click", (event) => {
    const button = event.target.closest("[data-battle-tab]");
    if (!button) return;

    setSelectedBattleTab(button.dataset.battleTab);
  });
}
function bindBattlePrepareControls() {
  document.addEventListener("input", (event) => {
    const target = event.target;
    if (!(target instanceof HTMLInputElement)) return;
    if (target.id !== "battlePrepareSearchInput") return;

    appState.battlePrepareSearchKeyword = target.value || "";
    renderBattleOwnedCharacters();
    renderBattlePrepareDetail();
  });

  document.addEventListener("click", (event) => {
    const button = event.target.closest("[data-battle-prepare-filter]");
    if (!button) return;

    appState.battlePrepareFilter = button.dataset.battlePrepareFilter || "all";
    renderBattleOwnedCharacters();
    renderBattlePrepareDetail();
    renderBattlePrepareControls();
  });
}

function renderBattlePrepareControls() {
  const input = document.getElementById("battlePrepareSearchInput");
  if (input && input.value !== (appState.battlePrepareSearchKeyword || "")) {
    input.value = appState.battlePrepareSearchKeyword || "";
  }

  document.querySelectorAll("[data-battle-prepare-filter]").forEach((button) => {
    button.classList.toggle(
      "active",
      button.dataset.battlePrepareFilter === (appState.battlePrepareFilter || "all")
    );
  });
}

function normalizeBattlePrepareText(text) {
  return String(text || "").trim().toLowerCase();
}

function getFilteredBattlePrepareCharacters() {
  const ownedCharacters = getOwnedCharacters();
  const keyword = normalizeBattlePrepareText(appState.battlePrepareSearchKeyword);
  const filter = appState.battlePrepareFilter || "all";

  return ownedCharacters.filter((character) => {
    const inParty = isCharacterInBattleParty(character.id);

    if (filter === "party" && !inParty) return false;
    if (filter === "reserve" && inParty) return false;

    if (!keyword) return true;

    return (
      normalizeBattlePrepareText(character.name).includes(keyword) ||
      normalizeBattlePrepareText(character.worldName).includes(keyword)
    );
  });
}

function ensureVisibleBattlePrepareCharacterId(filteredCharacters) {
  const list = Array.isArray(filteredCharacters) ? filteredCharacters : [];
  const ids = list.map((character) => character.id);

  if (ids.length === 0) {
    appState.selectedBattlePrepareCharacterId = null;
    return null;
  }

  if (ids.includes(appState.selectedBattlePrepareCharacterId)) {
    return appState.selectedBattlePrepareCharacterId;
  }

  const firstPartyId = getBattlePartyCharacterIds().find((id) => ids.includes(id));
  appState.selectedBattlePrepareCharacterId = firstPartyId || ids[0];
  return appState.selectedBattlePrepareCharacterId;
}
function ensureSelectedBattleEnemyPreviewIndex() {
  const enemies = Array.isArray(appState.battle?.enemies) ? appState.battle.enemies : [];

  if (enemies.length === 0) {
    appState.selectedBattleEnemyPreviewIndex = null;
    return null;
  }

  if (
    Number.isInteger(appState.selectedBattleEnemyPreviewIndex) &&
    enemies[appState.selectedBattleEnemyPreviewIndex]
  ) {
    return appState.selectedBattleEnemyPreviewIndex;
  }

  const currentIndex =
    Number.isInteger(appState.battle.currentEnemyIndex) &&
    enemies[appState.battle.currentEnemyIndex]
      ? appState.battle.currentEnemyIndex
      : 0;

  appState.selectedBattleEnemyPreviewIndex = currentIndex;
  return currentIndex;
}

function renderBattleEnemySummary() {
  const container = document.getElementById("battleEnemySummary");
  if (!container) return;

  if (!appState.battle.active || !appState.battle.enemies?.length) {
    container.innerHTML = `<div class="empty-state">进入战斗后，这里会显示世界和遭遇信息。</div>`;
    return;
  }

  const enemies = appState.battle.enemies;
  const remainingCount = enemies.filter((enemy) => !enemy.defeated).length;
  const defeatedCount = enemies.filter((enemy) => enemy.defeated).length;
  const currentEnemy = getCurrentEnemy();

  container.innerHTML = `
    <div class="battle-enemy-summary__grid">
      <div class="stat">
        <span class="stat__label">当前世界</span>
        <span class="stat__value">${appState.battle.worldName || "未知"}</span>
      </div>
      <div class="stat">
        <span class="stat__label">敌人总数</span>
        <span class="stat__value">${enemies.length}</span>
      </div>
      <div class="stat">
        <span class="stat__label">剩余敌人</span>
        <span class="stat__value">${remainingCount}</span>
      </div>
      <div class="stat">
        <span class="stat__label">已击败</span>
        <span class="stat__value">${defeatedCount}</span>
      </div>
      <div class="stat">
        <span class="stat__label">当前敌人</span>
        <span class="stat__value">${currentEnemy ? currentEnemy.name : "无"}</span>
      </div>
      <div class="stat">
        <span class="stat__label">当前进度</span>
        <span class="stat__value">${Math.min(appState.battle.currentEnemyIndex + 1, enemies.length)} / ${enemies.length}</span>
      </div>
    </div>
  `;
}

function renderBattleEnemyPreview() {
  const container = document.getElementById("battleEnemyPreview");
  if (!container) return;

  if (!appState.battle.active || !appState.battle.enemies?.length) {
    container.innerHTML = `<div class="empty-state">进入战斗后，这里会显示当前预览的敌人信息。</div>`;
    return;
  }

  const previewIndex = ensureSelectedBattleEnemyPreviewIndex();
  const enemy = previewIndex !== null ? appState.battle.enemies[previewIndex] : null;

  if (!enemy) {
    container.innerHTML = `<div class="empty-state">当前没有可预览的敌人。</div>`;
    return;
  }

  let stateLabel = "待上场";
  if (enemy.defeated) stateLabel = "已击败";
  if (previewIndex === appState.battle.currentEnemyIndex && !enemy.defeated) stateLabel = "当前敌人";

  container.innerHTML = `
    <div class="card">
      <div class="character-row">
        ${getPortraitHtml(enemy.raw, "small")}
        <div class="character-row__body">
          <div class="card__header">
            <div>
              <div class="card__title">${enemy.name}</div>
              <div class="card__subtitle">第 ${previewIndex + 1} / ${appState.battle.enemies.length} 名敌人</div>
            </div>
            <span class="tag">${stateLabel}</span>
          </div>

          <div class="resource-group">
            ${getResourceHtml("HP", enemy.currentHp, enemy.stats.maxHp, "hp")}
            ${getResourceHtml("MP", enemy.currentMp, enemy.stats.maxMp, "mp")}
          </div>

          <div class="card__stats">
            <div class="stat"><span class="stat__label">等级</span><span class="stat__value">${enemy.level}</span></div>
            <div class="stat"><span class="stat__label">攻击</span><span class="stat__value">${enemy.stats.attack}</span></div>
            <div class="stat"><span class="stat__label">防御</span><span class="stat__value">${enemy.stats.defense}</span></div>
            <div class="stat"><span class="stat__label">速度</span><span class="stat__value">${getCurrentSpeed(enemy)}</span></div>
            <div class="stat"><span class="stat__label">暴击</span><span class="stat__value">${getCurrentCrit(enemy)}%</span></div>
          </div>

          <div class="battle-status-box">
            <div class="battle-status-box__title">状态效果</div>
            <div class="battle-status-box__tags">
              ${renderStatusTags(enemy)}
              ${enemy.summon && enemy.summon.currentHp > 0 ? `<span class="tag">召唤：${enemy.summon.name}</span>` : ""}
              ${!renderStatusTags(enemy) && !(enemy.summon && enemy.summon.currentHp > 0) ? `<span class="tag tag--neutral">当前无状态</span>` : ""}
            </div>
          </div>

          ${getBattleCaptureRequirementHtml(enemy)}
        </div>
      </div>
    </div>
  `;
}
function getBattleTabText(tab) {
  if (tab === "prepare") return "编队";
  if (tab === "enemy") return "敌情";
  if (tab === "combat") return "战斗";
  return "编队";
}
function getBattlePartyAverageLevel() {
  const units = Array.isArray(appState.battle?.partyUnits) ? appState.battle.partyUnits : [];
  if (units.length === 0) return 1;

  const totalLevel = units.reduce((sum, unit) => {
    return sum + Math.max(1, Number(unit?.level) || 1);
  }, 0);

  return totalLevel / units.length;
}

function getBattleEscapeFailRate() {
  const enemy = getCurrentEnemy();
  if (!enemy) return 0;

  const averageLevel = getBattlePartyAverageLevel();
  const levelGap = Math.max(0, enemy.level - averageLevel);

  return Math.min(0.8, levelGap * 0.1);
}

function attemptBattleEscape() {
  if (!appState.battle.active) {
    alert("当前没有进行中的战斗。");
    return;
  }

  const enemy = getCurrentEnemy();
  const averageLevel = getBattlePartyAverageLevel();
  const failRate = getBattleEscapeFailRate();
  const failRateText = Math.round(failRate * 100);

  const ok = confirm(
    `确定尝试逃跑吗？\n当前敌人：${enemy ? enemy.name : "无"} Lv.${enemy ? enemy.level : "-"}\n当前出战队伍平均等级：${averageLevel.toFixed(1)}\n预计逃跑失败率：${failRateText}%`
  );
  if (!ok) return;

  if (Math.random() < failRate) {
    pushBattleLog(
      "warn",
      `逃跑失败！${enemy ? enemy.name : "敌人"} 拦住了去路（失败率 ${failRateText}%）。`
    );
    enemyTurn();
    return;
  }

  pushNotice(`你成功从【${appState.battle.worldName || "当前世界"}】逃跑了。`, "success");
  appState.battleResult = null;
  appState.battle = createEmptyBattleState();
  appState.selectedBattleEnemyPreviewIndex = null;
  appState.selectedBattleTab = "prepare";
  renderAll();
}
function getBattleTabPanelElement(tab) {
  const panelMap = {
    prepare: document.getElementById("battleTabPrepare"),
    enemy: document.getElementById("battleTabEnemy"),
    combat: document.getElementById("battleTabCombat")
  };

  return panelMap[tab] || null;
}

function scrollBattleTabPanelIntoView(tab) {
  if (window.innerWidth <= 980) return;

  const panel = getBattleTabPanelElement(tab);
  if (!panel) return;

  const summaryBar = document.getElementById("battleQuickSummaryBar");

  requestAnimationFrame(() => {
    const summaryHeight = summaryBar ? summaryBar.getBoundingClientRect().height : 0;
    const top = window.scrollY + panel.getBoundingClientRect().top - summaryHeight - 28;

    window.scrollTo({
      top: Math.max(top, 0),
      behavior: "smooth"
    });
  });
}
function renderBattleQuickSummaryBar() {
  const container = document.getElementById("battleQuickSummaryBar");
  if (!container) return;

  const currentTab = appState.selectedBattleTab || "prepare";
  const isBattleActive =
    appState.battle.active &&
    Array.isArray(appState.battle.enemies) &&
    appState.battle.enemies.length > 0;

  container.classList.toggle("battle-summary-strip--inactive", !isBattleActive);

  let infoText = `当前页签：${getBattleTabText(currentTab)} ｜ 未开战`;
  if (isBattleActive) {
    const currentEnemy = getCurrentEnemy();
    const remainingCount = appState.battle.enemies.filter((enemy) => !enemy.defeated).length;
    const totalCount = appState.battle.enemies.length;

    infoText =
      `当前页签：${getBattleTabText(currentTab)} ｜ 世界：${appState.battle.worldName || "未知"} ｜ 当前敌人：${currentEnemy ? currentEnemy.name : "无"} ｜ 剩余：${remainingCount}/${totalCount}`;
  }

  container.innerHTML = `
    <div class="battle-summary-strip__info">${infoText}</div>

    <div class="battle-summary-strip__tabs">
      <button class="battle-summary-tab ${currentTab === "prepare" ? "active" : ""}" data-battle-tab="prepare">编队</button>
      <button class="battle-summary-tab ${currentTab === "enemy" ? "active" : ""}" data-battle-tab="enemy">敌情</button>
      <button class="battle-summary-tab ${currentTab === "combat" ? "active" : ""}" data-battle-tab="combat">战斗</button>
    </div>
  `;
}
function setSelectedBattleTab(tab) {
  const allowedTabs = ["prepare", "enemy", "combat"];
  if (!allowedTabs.includes(tab)) return;

  if (appState.selectedBattleTab === tab) {
    renderBattleSubtabs();
    return;
  }

  appState.selectedBattleTab = tab;
  renderBattleSubtabs();
  scrollBattleTabPanelIntoView(tab);
}

function renderBattleSubtabs() {
  const currentTab = appState.selectedBattleTab || "prepare";

  document.querySelectorAll("[data-battle-tab]").forEach((button) => {
    button.classList.toggle("active", button.dataset.battleTab === currentTab);
  });

  const panelMap = {
    prepare: document.getElementById("battleTabPrepare"),
    enemy: document.getElementById("battleTabEnemy"),
    combat: document.getElementById("battleTabCombat")
  };

  Object.entries(panelMap).forEach(([key, panel]) => {
    if (!panel) return;
    panel.classList.toggle("active", key === currentTab);
  });

  renderBattleQuickSummaryBar();
}
function bindBattleButtons() {
  document.getElementById("randomTravelBtn").addEventListener("click", () => {
    if (appState.battle.active) {
      alert("请先结束当前战斗。");
      return;
    }
    startBattleByRandomWorld();
  });

  document.getElementById("endBattleBtn").addEventListener("click", () => {
    attemptBattleEscape();
  });

  const actionBox = document.querySelector(".battle-actions");
  if (!actionBox) return;

  actionBox.addEventListener("click", (event) => {
    const target = event.target.closest("[data-battle-action]");
    if (!target) return;

    const action = target.dataset.battleAction;
    if (action === "basic") {
      performPlayerBasicAttack();
      return;
    }
    if (action === "capture") {
      attemptCapture();
      return;
    }
	if (action === "swap") {
	  performBattlePartySwitch();
	  return;
	}
	if (action === "potion") {
	  useBattlePotion();
	  return;
	}
    if (action === "skill") {
      const skillIndex = Number(target.dataset.skillIndex);
      usePlayerSkill(skillIndex);
    }
  });
}

function renderAll() {
  renderHomeSummary();
  renderBattleView();
  renderEnhanceView();
  renderStoryView();
  renderNoticeLayer();
  renderBattleResultLayer();
}

function renderHomeSummary() {
  const container = document.getElementById("homeSummary");
  const ownedCount = appState.save.ownedCharacterIds.length;
  const totalCount = appState.db.characters.length;
  const unlockedWorldCount = appState.save.unlockedWorldIds.length;
  const equipmentCount = appState.save.inventoryEquipmentIds.length;
  const battlePartyIds = getBattlePartyCharacterIds();
  const selectedId = battlePartyIds[0] || appState.save.lastSelectedBattleCharacterId;
  const expInfo = selectedId ? getExpProgressInfo(selectedId) : null;
  const battlePartyNames = battlePartyIds.map((id) => getCharacterName(id)).filter(Boolean);

  container.innerHTML = `
    <div class="summary-item">
      <div class="summary-item__label">已拥有角色</div>
      <div class="summary-item__value">${ownedCount} / ${totalCount}</div>
    </div>
    <div class="summary-item">
      <div class="summary-item__label">已解锁世界</div>
      <div class="summary-item__value">${unlockedWorldCount} / ${appState.db.worlds.length}</div>
    </div>
    <div class="summary-item">
      <div class="summary-item__label">装备数量</div>
      <div class="summary-item__value">${equipmentCount}</div>
    </div>
    <div class="summary-item">
      <div class="summary-item__label">当前出战队伍</div>
      <div class="summary-item__value">${battlePartyNames.length > 0 ? battlePartyNames.join(" / ") : "未选择"}</div>
      ${expInfo ? `<div class="summary-exp">1号位：Lv.${expInfo.level}${expInfo.isMax ? "｜已满级" : `｜${expInfo.exp}/${expInfo.need}`}</div>` : ""}
    </div>
  `;
}

function renderBattleView() {
  renderWorldButtons();
  renderBattlePrepareControls();
  renderBattleOwnedCharacters();
  renderBattlePrepareDetail();
  renderBattleEnemySummary();
  renderBattleEnemyPreview();
  renderEnemyQueue();
  renderBattleStage();
  renderBattleQuickLog();
  renderBattleActions();
  renderBattleLog();
  renderBattleQuickSummaryBar();
  renderBattleSubtabs();
}
function renderBattleOwnedCharacters() {
  const container = document.getElementById("battleOwnedCharacters");
  if (!container) return;

  const filteredCharacters = getFilteredBattlePrepareCharacters();
  const battlePartyIds = getBattlePartyCharacterIds();
  const selectedCharacterId = ensureVisibleBattlePrepareCharacterId(filteredCharacters);

  if (filteredCharacters.length === 0) {
    container.innerHTML = `
      <div class="equip-header-card">
        <div class="equip-header-card__title">当前出战顺序</div>
        <div class="equip-header-card__desc">
          ${battlePartyIds.length > 0
            ? battlePartyIds.map((id, index) => `${index + 1}号位：${getCharacterName(id)}`).join(" ｜ ")
            : "尚未设置出战队伍"}
        </div>
      </div>

      <div class="empty-state">没有符合当前搜索或筛选条件的角色。</div>
    `;
    return;
  }

  container.innerHTML = `
    <div class="equip-header-card">
      <div class="equip-header-card__title">当前出战顺序</div>
      <div class="equip-header-card__desc">
        ${battlePartyIds.length > 0
          ? battlePartyIds.map((id, index) => `${index + 1}号位：${getCharacterName(id)}`).join(" ｜ ")
          : "尚未设置出战队伍"}
      </div>
    </div>

    ${filteredCharacters.map((character) => {
      const progress = getCharacterProgress(character.id);
      const stats = getCalculatedStats(character.id);
      const partyIndex = battlePartyIds.indexOf(character.id);
      const isInParty = partyIndex !== -1;
      const isActive = selectedCharacterId === character.id;

      return `
        <button class="battle-prepare-item ${isActive ? "battle-prepare-item--active" : ""}" data-battle-prepare-select="${character.id}">
          <div class="character-row">
            ${getPortraitHtml(character, "small")}
            <div class="character-row__body">
              <div class="battle-prepare-item__top">
                <div>
                  <div class="battle-prepare-item__name">${character.name}</div>
                  <div class="battle-prepare-item__meta">${character.worldName}</div>
                </div>
                <span class="tag">${isInParty ? `${partyIndex + 1}号位出战` : "未编入队伍"}</span>
              </div>

              <div class="battle-prepare-item__stats">
                Lv.${progress.level} ｜ 攻 ${stats.attack} ｜ 防 ${stats.defense} ｜ 速 ${stats.speed}
              </div>
            </div>
          </div>
        </button>
      `;
    }).join("")}
  `;

  container.querySelectorAll("[data-battle-prepare-select]").forEach((button) => {
    button.addEventListener("click", () => {
      appState.selectedBattlePrepareCharacterId = button.dataset.battlePrepareSelect;
      renderBattleOwnedCharacters();
      renderBattlePrepareDetail();
    });
  });
}
function renderBattlePrepareDetail() {
  const container = document.getElementById("battlePrepareDetail");
  if (!container) return;

  const filteredCharacters = getFilteredBattlePrepareCharacters();
  const selectedCharacterId = ensureVisibleBattlePrepareCharacterId(filteredCharacters);

  if (!selectedCharacterId) {
    container.innerHTML = `<div class="empty-state">没有符合当前搜索或筛选条件的角色。</div>`;
    return;
  }

  const character = getCharacterById(selectedCharacterId);
  if (!character) {
    container.innerHTML = `<div class="empty-state">未找到该角色数据。</div>`;
    return;
  }

  const progress = getCharacterProgress(character.id);
  const stats = getCalculatedStats(character.id);
  const battlePartyIds = getBattlePartyCharacterIds();
  const partyIndex = battlePartyIds.indexOf(character.id);
  const isInParty = partyIndex !== -1;

  container.innerHTML = `
    <div class="card">
      <div class="character-row">
        ${getPortraitHtml(character, "small")}
        <div class="character-row__body">
          <div class="card__header">
            <div>
              <div class="card__title">${character.name}</div>
              <div class="card__subtitle">${character.worldName}</div>
            </div>
            <span class="tag">${isInParty ? `${partyIndex + 1}号位出战` : "未编入队伍"}</span>
          </div>

          <div class="card__stats">
            <div class="stat"><span class="stat__label">等级</span><span class="stat__value">${progress.level}</span></div>
            <div class="stat"><span class="stat__label">攻击</span><span class="stat__value">${stats.attack}</span></div>
            <div class="stat"><span class="stat__label">防御</span><span class="stat__value">${stats.defense}</span></div>
            <div class="stat"><span class="stat__label">耐力</span><span class="stat__value">${stats.endurance}</span></div>
            <div class="stat"><span class="stat__label">速度</span><span class="stat__value">${stats.speed}</span></div>
            <div class="stat"><span class="stat__label">暴击</span><span class="stat__value">${stats.crit}%</span></div>
            <div class="stat"><span class="stat__label">最大MP</span><span class="stat__value">${stats.maxMp}</span></div>
          </div>

          ${getCharacterSkillPreviewHtml(character)}

          <div class="battle-world-buttons">
            <button class="inline-button" data-battle-detail-toggle="${character.id}" ${appState.battle.active ? "disabled" : ""}>
              ${isInParty ? "移出队伍" : "加入队伍"}
            </button>
          </div>
        </div>
      </div>
    </div>
  `;

  const toggleButton = container.querySelector("[data-battle-detail-toggle]");
  if (toggleButton) {
    toggleButton.addEventListener("click", () => {
      toggleBattlePartySelection(toggleButton.dataset.battleDetailToggle);
    });
  }
}
function renderWorldButtons() {
  const container = document.getElementById("worldSelectButtons");
  const unlockedWorlds = appState.db.worlds.filter((world) => appState.save.unlockedWorldIds.includes(world.id));

  if (unlockedWorlds.length === 0) {
    container.innerHTML = `<span class="muted">还没有已解锁世界，先点上面的“随机穿越”。</span>`;
    return;
  }

  container.innerHTML = unlockedWorlds.map((world) => `
    <button class="inline-button inline-button--secondary" data-select-world="${world.id}">
      ${world.name}
    </button>
  `).join("");

  container.querySelectorAll("[data-select-world]").forEach((button) => {
    button.addEventListener("click", () => {
      if (appState.battle.active) {
        alert("请先结束当前战斗。");
        return;
      }
      startBattleByWorldId(button.dataset.selectWorld);
    });
  });
}

function renderEnemyQueue() {
  const container = document.getElementById("enemyQueueList");
  if (!container) return;

  if (!appState.battle.active || appState.battle.enemies.length === 0) {
    container.innerHTML = `<div class="empty-state">当前没有敌方队列。</div>`;
    return;
  }

  const previewIndex = ensureSelectedBattleEnemyPreviewIndex();

  container.innerHTML = appState.battle.enemies.map((enemy, index) => {
    let stateLabel = "待上场";
    if (enemy.defeated) stateLabel = "已击败";
    if (index === appState.battle.currentEnemyIndex && !enemy.defeated) stateLabel = "当前敌人";

    const isPreview = index === previewIndex;
    const isCurrent = index === appState.battle.currentEnemyIndex && !enemy.defeated;
    const isDefeated = enemy.defeated;

    return `
      <button
        class="battle-enemy-row ${isPreview ? "battle-enemy-row--active" : ""} ${isCurrent ? "battle-enemy-row--current" : ""} ${isDefeated ? "battle-enemy-row--defeated" : ""}"
        data-battle-enemy-preview-index="${index}"
      >
        <div class="battle-enemy-row__top">
          <div class="battle-enemy-row__name">${enemy.name}</div>
          <span class="tag">${stateLabel}</span>
        </div>
        <div class="battle-enemy-row__meta">
          Lv.${enemy.level} ｜ HP ${Math.max(0, enemy.currentHp)} / ${enemy.stats.maxHp}
        </div>
      </button>
    `;
  }).join("");

  container.querySelectorAll("[data-battle-enemy-preview-index]").forEach((button) => {
    button.addEventListener("click", () => {
      appState.selectedBattleEnemyPreviewIndex = Number(button.dataset.battleEnemyPreviewIndex);
      renderEnemyQueue();
      renderBattleEnemyPreview();
    });
  });
}

function renderBattleActions() {
  const container = document.querySelector(".battle-actions");
  const infoBox = document.getElementById("battleSkillInfo");
  if (!container) return;

  if (!appState.battle.active || !appState.battle.player) {
    container.innerHTML = `
      <button class="inline-button" disabled>普通攻击</button>
      <button class="inline-button inline-button--secondary" disabled>捕获</button>
      <button class="inline-button inline-button--secondary" disabled>换人</button>
      <button class="inline-button inline-button--secondary" disabled>回血药水</button>
    `;

    if (infoBox) {
      infoBox.innerHTML = `进入战斗后，这里会显示当前角色的技能说明。`;
    }
    return;
  }

  const player = appState.battle.player;
  const skills = player.raw.skills || [];
  const nextSwapIndex = getNextAvailableBattlePartyIndex();
  const canSwap = nextSwapIndex !== -1;
  const nextSwapUnit = canSwap ? getBattlePartyUnitByIndex(nextSwapIndex) : null;

  const potionUsesRemaining = appState.battle.potionUsesRemaining || 0;
  const canUsePotion = potionUsesRemaining > 0 && player.currentHp < player.stats.maxHp;

  container.innerHTML = `
    <button class="inline-button" data-battle-action="basic">
      ${player.raw.basicAttack?.name || "普通攻击"}
    </button>
    <button class="inline-button inline-button--secondary" data-battle-action="capture">
      捕获
    </button>
    <button class="inline-button inline-button--secondary" data-battle-action="swap" ${canSwap ? "" : "disabled"}>
      ${canSwap ? `换人（${nextSwapUnit.name}）` : "换人"}
    </button>
    <button class="inline-button inline-button--secondary" data-battle-action="potion" ${canUsePotion ? "" : "disabled"}>
      回血药水（${potionUsesRemaining}/${BATTLE_POTION_MAX_USES}）
    </button>
    ${skills.map((skill, index) => {
      const disabled = player.currentMp < skill.mpCost ? "disabled" : "";
      return `
        <button class="inline-button inline-button--secondary" data-battle-action="skill" data-skill-index="${index}" ${disabled}>
          ${skill.name} (${skill.mpCost}MP)
        </button>
      `;
    }).join("")}
  `;

  renderBattleSkillInfo(player);
}
function getCharacterSkillPreviewHtml(character) {
  if (!character) return "";

  const basicAttack = character.basicAttack || null;
  const skills = character.skills || [];
  const passive = character.passive || null;

  return `
    <div class="skill-help-title">战前技能预览</div>
    <div class="skill-help-list">
      ${basicAttack ? `
        <div class="skill-help-item">
          <div class="skill-help-name">${basicAttack.name}</div>
          <div class="skill-help-meta">普通攻击</div>
          <div class="skill-help-desc">
            ${basicAttack.description || "基础攻击。"}
            ${basicAttack.mpGain ? ` 命中后回复 ${basicAttack.mpGain} MP。` : ""}
          </div>
        </div>
      ` : ""}

      ${skills.map((skill) => `
        <div class="skill-help-item">
          <div class="skill-help-name">${skill.name}</div>
          <div class="skill-help-meta">${skill.mpCost} MP</div>
          <div class="skill-help-desc">${skill.description || "暂无说明。"}</div>
        </div>
      `).join("")}

      ${passive ? `
        <div class="skill-help-item">
          <div class="skill-help-name">${passive.name}</div>
          <div class="skill-help-meta">被动</div>
          <div class="skill-help-desc">${passive.description || "暂无说明。"}</div>
        </div>
      ` : ""}
    </div>
  `;
}
function renderBattleSkillInfo(player) {
  const infoBox = document.getElementById("battleSkillInfo");
  if (!infoBox) return;

  const basicAttack = player.raw.basicAttack || null;
  const skills = player.raw.skills || [];
  const passive = player.raw.passive || null;

  infoBox.innerHTML = `
    <div class="skill-help-title">技能说明</div>
    <div class="skill-help-list">
      ${basicAttack ? `
        <div class="skill-help-item">
          <div class="skill-help-name">${basicAttack.name}</div>
          <div class="skill-help-meta">普通攻击</div>
          <div class="skill-help-desc">${basicAttack.description || "基础攻击。"}${basicAttack.mpGain ? ` 命中后回复 ${basicAttack.mpGain} MP。` : ""}</div>
        </div>
      ` : ""}

      ${skills.map((skill) => `
        <div class="skill-help-item">
          <div class="skill-help-name">${skill.name}</div>
          <div class="skill-help-meta">${skill.mpCost} MP</div>
          <div class="skill-help-desc">${skill.description || "暂无说明。"}</div>
        </div>
      `).join("")}

      ${passive ? `
        <div class="skill-help-item">
          <div class="skill-help-name">${passive.name}</div>
          <div class="skill-help-meta">被动</div>
          <div class="skill-help-desc">${passive.description || "暂无说明。"}</div>
        </div>
      ` : ""}
    </div>
  `;
}
function renderBattleStage() {
  const container = document.getElementById("battleStage");

  if (!appState.battle.active || !appState.battle.player) {
    container.innerHTML = `
      <div class="empty-state">当前没有进行中的战斗。</div>
      <div class="empty-state">点击“随机穿越”或选择已解锁世界进入战斗。</div>
    `;
    return;
  }

  const player = appState.battle.player;
  const enemy = getCurrentEnemy();
  const partyUnits = appState.battle.partyUnits || [];
  const currentPartyIndex = appState.battle.currentPartyIndex;

  const partyStatusHtml = `
    <div class="card">
      <div class="card__header">
        <div>
          <div class="card__title">轮换队伍</div>
          <div class="card__subtitle">主动换人会跳过本回合；角色保留离场时状态</div>
        </div>
      </div>
      <div class="card__stats">
        ${partyUnits.map((unit, index) => {
          let stateText = "已倒下";
          if (unit.currentHp > 0) {
            stateText = index === currentPartyIndex
              ? "当前上场"
              : `待命｜HP ${unit.currentHp}/${unit.stats.maxHp}｜MP ${unit.currentMp}/${unit.stats.maxMp}`;
          }
      
          return `
            <div class="stat">
              <span class="stat__label">${index + 1}号位｜${unit.name}</span>
              <span class="stat__value">${stateText}</span>
            </div>
          `;
        }).join("")}
      
        <div class="stat">
          <span class="stat__label">回血药水</span>
          <span class="stat__value">${appState.battle.potionUsesRemaining || 0} / ${BATTLE_POTION_MAX_USES}</span>
        </div>
      </div>
    </div>
  `;

  container.innerHTML = `
    <div class="battle-side">
      <div class="battle-side__title">我方｜${player.name}（${currentPartyIndex + 1}号位）</div>
      <div class="battle-unit">
        ${getPortraitHtml(player.raw, "small")}
        <div class="battle-unit__body">
          <div class="muted">${appState.battle.worldName}</div>
          <div class="resource-group">
            ${getResourceHtml("HP", player.currentHp, player.stats.maxHp, "hp")}
            ${getResourceHtml("MP", player.currentMp, player.stats.maxMp, "mp")}
          </div>
          <div class="card__stats">
            <div class="stat"><span class="stat__label">攻击</span><span class="stat__value">${player.stats.attack}</span></div>
            <div class="stat"><span class="stat__label">防御</span><span class="stat__value">${player.stats.defense}</span></div>
            <div class="stat"><span class="stat__label">速度</span><span class="stat__value">${getCurrentSpeed(player)}</span></div>
            <div class="stat"><span class="stat__label">暴击</span><span class="stat__value">${getCurrentCrit(player)}%</span></div>
          </div>
          <div class="battle-status-box">
            <div class="battle-status-box__title">状态效果</div>
            <div class="battle-status-box__tags">
              ${renderStatusTags(player)}
              ${player.summon && player.summon.currentHp > 0 ? `<span class="tag">召唤：${player.summon.name}</span>` : ""}
              ${!renderStatusTags(player) && !(player.summon && player.summon.currentHp > 0) ? `<span class="tag tag--neutral">当前无状态</span>` : ""}
            </div>
          </div>
        </div>
      </div>
      ${partyStatusHtml}
    </div>

    <div class="battle-side">
      <div class="battle-side__title">敌方｜${enemy ? enemy.name : "无"}</div>
      ${enemy ? `
        <div class="battle-unit">
          ${getPortraitHtml(enemy.raw, "small")}
          <div class="battle-unit__body">
            <div class="muted">第 ${appState.battle.currentEnemyIndex + 1} / ${appState.battle.enemies.length} 名敌人</div>
            <div class="resource-group">
              ${getResourceHtml("HP", enemy.currentHp, enemy.stats.maxHp, "hp")}
              ${getResourceHtml("MP", enemy.currentMp, enemy.stats.maxMp, "mp")}
            </div>
            <div class="card__stats">
              <div class="stat"><span class="stat__label">攻击</span><span class="stat__value">${enemy.stats.attack}</span></div>
              <div class="stat"><span class="stat__label">防御</span><span class="stat__value">${enemy.stats.defense}</span></div>
              <div class="stat"><span class="stat__label">速度</span><span class="stat__value">${getCurrentSpeed(enemy)}</span></div>
              <div class="stat"><span class="stat__label">暴击</span><span class="stat__value">${getCurrentCrit(enemy)}%</span></div>
            </div>
            <div class="battle-status-box">
              <div class="battle-status-box__title">状态效果</div>
              <div class="battle-status-box__tags">
                ${renderStatusTags(enemy)}
                ${enemy.summon && enemy.summon.currentHp > 0 ? `<span class="tag">召唤：${enemy.summon.name}</span>` : ""}
                ${!renderStatusTags(enemy) && !(enemy.summon && enemy.summon.currentHp > 0) ? `<span class="tag tag--neutral">当前无状态</span>` : ""}
              </div>
            </div>
            ${getBattleCaptureRequirementHtml(enemy)}
          </div>
        </div>
      ` : `<div class="empty-state">当前没有敌人。</div>`}
    </div>
  `;
}

function renderStatusTags(unit) {
  const tags = [];
  if (!unit || !unit.statuses) return "";
  unit.statuses.forEach((status) => {
    const textMap = {
      stun: "眩晕",
      freeze: "冻结",
      poison: "中毒",
      mark: "标记",
      buff_attack: "攻击提升",
      buff_defense: "防御提升",
      buff_speed: "速度提升"
    };
    tags.push(`<span class="tag">${textMap[status.type] || status.type} ${status.duration}回合</span>`);
  });
  return tags.join("");
}
function getBattleQuickLogs(limit = BATTLE_QUICK_LOG_LIMIT) {
  const logs = Array.isArray(appState.battle.logs) ? appState.battle.logs : [];
  if (logs.length <= limit) {
    return logs;
  }
  return logs.slice(logs.length - limit);
}

function renderBattleQuickLog() {
  const container = document.getElementById("battleQuickLog");
  if (!container) return;

  const logs = getBattleQuickLogs();

  if (!appState.battle.active || logs.length === 0) {
    container.innerHTML = `
      <div class="battle-quick-log__empty">即时战报会显示最近 ${BATTLE_QUICK_LOG_LIMIT} 条战斗信息。</div>
    `;
    return;
  }

  container.innerHTML = `
    <div class="battle-quick-log__title">即时战报</div>
    <div class="battle-quick-log__list">
      ${logs.map((item) => `
        <div class="battle-quick-log__item battle-quick-log__item--${item.type}">
          ${item.text}
        </div>
      `).join("")}
    </div>
  `;
}
function renderBattleLog() {
  const container = document.getElementById("battleLog");
  const logs = appState.battle.logs || [];

  if (logs.length === 0) {
    container.innerHTML = `<div class="empty-state">战斗日志会显示在这里。</div>`;
    return;
  }

  container.innerHTML = logs.map((item) => `
    <div class="log-item log-item--${item.type}">${item.text}</div>
  `).join("");
}
function pushNotice(text, type = "success") {
  const id = `notice_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

  appState.notices.push({
    id,
    text,
    type
  });

  renderNoticeLayer();

  setTimeout(() => {
    appState.notices = appState.notices.filter((item) => item.id !== id);
    renderNoticeLayer();
  }, 2600);
}

function renderNoticeLayer() {
  let layer = document.getElementById("noticeLayer");

  if (!layer) {
    layer = document.createElement("div");
    layer.id = "noticeLayer";
    layer.className = "notice-layer";
    document.body.appendChild(layer);
  }

  if (!appState.notices || appState.notices.length === 0) {
    layer.innerHTML = "";
    return;
  }

  layer.innerHTML = appState.notices.map((item) => `
    <div class="notice-toast notice-toast--${item.type}">
      ${item.text}
    </div>
  `).join("");
}
function setBattleResult(data) {
  appState.battleResult = data;
}

function renderBattleResultLayer() {
  let layer = document.getElementById("battleResultLayer");

  if (!layer) {
    layer = document.createElement("div");
    layer.id = "battleResultLayer";
    layer.className = "battle-result-layer";
    document.body.appendChild(layer);
  }

  const result = appState.battleResult;
  if (!result) {
    layer.innerHTML = "";
    return;
  }

  layer.innerHTML = `
    <div class="battle-result-mask"></div>
    <div class="battle-result-card">
      <div class="battle-result-card__title">${result.title}</div>
      <div class="battle-result-card__subtitle">${result.subtitle || ""}</div>

      <div class="battle-result-card__body">
        ${(result.expGainText || result.expGain) ? `<div class="battle-result-row"><span>获得经验</span><strong>${result.expGainText || result.expGain}</strong></div>` : ""}
        ${result.levelUpSummary ? `<div class="battle-result-row"><span>等级提升</span><strong>${result.levelUpSummary}</strong></div>` : ""}
        ${result.leveledUp ? `<div class="battle-result-row"><span>等级提升</span><strong>Lv.${result.oldLevel} → Lv.${result.newLevel}</strong></div>` : ""}
        ${result.droppedEquipmentName ? `<div class="battle-result-row"><span>获得装备</span><strong>${result.droppedEquipmentName}</strong></div>` : ""}
      </div>

      <div class="battle-result-card__actions">
        <button class="inline-button" data-close-battle-result>确认</button>
      </div>
    </div>
  `;

  const closeBtn = layer.querySelector("[data-close-battle-result]");
  if (closeBtn) {
    closeBtn.addEventListener("click", () => {
      appState.battleResult = null;
      renderBattleResultLayer();
    });
  }
}
function renderEnhanceView() {
  const firstOwned = appState.save.ownedCharacterIds[0] || null;

  if (
    !appState.selectedEnhanceCharacterId ||
    !appState.save.ownedCharacterIds.includes(appState.selectedEnhanceCharacterId)
  ) {
    appState.selectedEnhanceCharacterId = firstOwned;
  }

  renderEnhanceCharacterList();
  renderEnhanceEquipmentList();
}

function renderEnhanceCharacterList() {
  const container = document.getElementById("enhanceCharacterList");
  const ownedCharacters = getOwnedCharacters();

  container.innerHTML = ownedCharacters.map((character) => {
    const progress = getCharacterProgress(character.id);
    const equipped = getEquipmentById(progress.equippedItemId);
    const stats = getCalculatedStats(character.id);
    const isSelected = appState.selectedEnhanceCharacterId === character.id;
const expInfo = getExpProgressInfo(character.id);

    return `
      <button class="card card--interactive ${isSelected ? "card--selected" : ""}" data-enhance-char="${character.id}">
        <div class="character-row">
          ${getPortraitHtml(character, "small")}
          <div class="character-row__body">
            <div class="card__header">
              <div>
                <div class="card__title">${character.name}</div>
                <div class="card__subtitle">${character.worldName}</div>
              </div>
              <span class="tag">${isSelected ? "当前强化对象" : `Lv.${progress.level}`}</span>
            </div>

            <div class="card__stats">
              <div class="stat"><span class="stat__label">攻击</span><span class="stat__value">${stats.attack}</span></div>
              <div class="stat"><span class="stat__label">防御</span><span class="stat__value">${stats.defense}</span></div>
              <div class="stat"><span class="stat__label">耐力</span><span class="stat__value">${stats.endurance}</span></div>
              <div class="stat"><span class="stat__label">速度</span><span class="stat__value">${stats.speed}</span></div>
              <div class="stat"><span class="stat__label">暴击</span><span class="stat__value">${stats.crit}%</span></div>
              <div class="stat"><span class="stat__label">最大MP</span><span class="stat__value">${stats.maxMp}</span></div>
            </div>

            <div class="muted">当前装备：${equipped ? equipped.name : "未装备"}</div>
            ${getExpBarHtml(expInfo)}
          </div>
        </div>
      </button>
    `;
  }).join("");

  container.querySelectorAll("[data-enhance-char]").forEach((button) => {
    button.addEventListener("click", () => {
      appState.selectedEnhanceCharacterId = button.dataset.enhanceChar;
      renderEnhanceView();
    });
  });
}

function renderEnhanceEquipmentList() {
  const container = document.getElementById("enhanceEquipmentList");
  const inventory = appState.save.inventoryEquipmentIds.map(getEquipmentById).filter(Boolean);
  const selectedCharacter = getCharacterById(appState.selectedEnhanceCharacterId);

  if (!selectedCharacter) {
    container.innerHTML = `<div class="empty-state">请先选择一个角色。</div>`;
    return;
  }

  const selectedProgress = getCharacterProgress(selectedCharacter.id);
  const selectedEquippedId = selectedProgress.equippedItemId;
  const currentStats = getCalculatedStats(selectedCharacter.id);

  container.innerHTML = `
    <div class="equip-header-card">
      <div class="equip-header-card__title">当前强化角色：${selectedCharacter.name}</div>
      <div class="equip-header-card__desc">点击右侧装备按钮即可穿戴。每个角色只能装备 1 件装备，每件装备同一时间只能被 1 个角色使用。</div>
    </div>

    ${inventory.map((item) => {
      const ownerId = getEquipmentOwnerId(item.id);
      const ownerName = ownerId ? getCharacterName(ownerId) : null;
      const isEquippedBySelected = selectedEquippedId === item.id;
      const previewStats = getPreviewStatsForCharacter(selectedCharacter.id, item.id);

      let actionHtml = "";
      if (isEquippedBySelected) {
        actionHtml = `<button class="inline-button inline-button--secondary" data-unequip-char="${selectedCharacter.id}">卸下</button>`;
      } else {
        actionHtml = `<button class="inline-button" data-equip-item="${item.id}" data-equip-char="${selectedCharacter.id}">
          ${ownerId ? "转移给当前角色" : "装备给当前角色"}
        </button>`;
      }

      return `
        <div class="card">
          <div class="card__header">
            <div>
              <div class="card__title">${item.name}</div>
              <div class="card__subtitle">${item.description}</div>
            </div>
            <span class="tag">${isEquippedBySelected ? "已装备" : ownerName ? `已装备：${ownerName}` : "未装备"}</span>
          </div>

<div class="card__tags">
  ${item.effects.map((effect) => `<span class="tag">${effect}</span>`).join("")}
  ${(item.specialEffects || [])
    .map((effect) => getSpecialEffectText(effect))
    .filter(Boolean)
    .map((text) => `<span class="tag tag--special">${text}</span>`)
    .join("")}
</div>

          ${renderEquipmentPreview(currentStats, previewStats, isEquippedBySelected)}

          <div class="equip-actions">
            ${actionHtml}
          </div>
        </div>
      `;
    }).join("")}
  `;

  container.querySelectorAll("[data-equip-item]").forEach((button) => {
    button.addEventListener("click", () => {
      const characterId = button.dataset.equipChar;
      const equipmentId = button.dataset.equipItem;
      equipItemToCharacter(characterId, equipmentId);
    });
  });

  container.querySelectorAll("[data-unequip-char]").forEach((button) => {
    button.addEventListener("click", () => {
      unequipItemFromCharacter(button.dataset.unequipChar);
    });
  });
}
function getPreviewStatsForCharacter(characterId, equipmentId) {
  const character = getCharacterById(characterId);
  const progress = getCharacterProgress(characterId);
  const equipment = getEquipmentById(equipmentId);

  if (!character || !progress) {
    return null;
  }

  return getCalculatedStatsFromRaw(character, progress.level, equipment);
}

function renderEquipmentPreview(currentStats, previewStats, isEquippedBySelected) {
  if (!currentStats || !previewStats) return "";

  return `
    <div class="equip-preview">
      <div class="equip-preview__title">${isEquippedBySelected ? "当前装备属性" : "装备后预览"}</div>
      <div class="equip-preview__grid">
        ${renderPreviewItem("攻击", currentStats.attack, previewStats.attack)}
        ${renderPreviewItem("防御", currentStats.defense, previewStats.defense)}
        ${renderPreviewItem("耐力", currentStats.endurance, previewStats.endurance)}
        ${renderPreviewItem("速度", currentStats.speed, previewStats.speed)}
        ${renderPreviewItem("暴击", currentStats.crit, previewStats.crit, "%")}
        ${renderPreviewItem("最大MP", currentStats.maxMp, previewStats.maxMp)}
      </div>
    </div>
  `;
}

function renderPreviewItem(label, currentValue, nextValue, suffix = "") {
  const delta = Number((nextValue - currentValue).toFixed(2));

  let deltaText = "±0";
  let deltaClass = "delta-neutral";

  if (delta > 0) {
    deltaText = `+${delta}${suffix}`;
    deltaClass = "delta-positive";
  } else if (delta < 0) {
    deltaText = `${delta}${suffix}`;
    deltaClass = "delta-negative";
  }

  return `
    <div class="equip-preview__item">
      <span class="equip-preview__label">${label}</span>
      <span class="equip-preview__value">${nextValue}${suffix}</span>
      <span class="equip-preview__delta ${deltaClass}">${deltaText}</span>
    </div>
  `;
}
function renderStoryView() {
  renderStoryCharacterList();

  if (!appState.selectedStoryCharacterId) {
    const firstOwned = appState.save.ownedCharacterIds[0];
    appState.selectedStoryCharacterId = firstOwned || null;
  }

  renderStoryDetail();
}

function renderStoryCharacterList() {
  const container = document.getElementById("storyCharacterList");
  const ownedCharacters = getOwnedCharacters();

  container.innerHTML = ownedCharacters.map((character) => `
    <button class="card card--interactive" data-story-char="${character.id}">
      <div class="character-row">
        ${getPortraitHtml(character, "small")}
        <div class="character-row__body">
          <div class="card__header">
            <div>
              <div class="card__title">${character.name}</div>
              <div class="card__subtitle">${character.worldName}</div>
            </div>
            <span class="tag">查看剧情</span>
          </div>
        </div>
      </div>
    </button>
  `).join("");

  container.querySelectorAll("[data-story-char]").forEach((button) => {
    button.addEventListener("click", () => {
      appState.selectedStoryCharacterId = button.dataset.storyChar;
      renderStoryDetail();
    });
  });
}

function renderStoryDetail() {
  const container = document.getElementById("storyDetail");
  const character = getCharacterById(appState.selectedStoryCharacterId);

  if (!character) {
    container.className = "story-detail empty-state";
    container.textContent = "没有可显示的角色。";
    return;
  }

const progress = getCharacterProgress(character.id);
const task = character.task;
const expInfo = getExpProgressInfo(character.id);
const taskInfo = getTaskProgressInfo(character.id);

  container.className = "story-detail";
  container.innerHTML = `
    <div class="story-layout">
      ${getPortraitHtml(character, "large")}
      <div class="story-text-block">
        <h3>${character.name}</h3>
        <p class="muted">${character.worldName}｜等级 ${progress.level}${expInfo.isMax ? "｜已满级" : `｜经验 ${expInfo.exp}/${expInfo.need}`}</p>
        ${getExpBarHtml(expInfo)}
		
        <h4>角色任务</h4>
        <p>${task.description}</p>
        ${getTaskProgressHtml(taskInfo)}

        <h4>初见剧情</h4>
        <p>${progress.storyFlags.firstMeet ? character.story.firstMeet : "尚未解锁。"}</p>
        
        <h4>任务达成剧情</h4>
        <p>${progress.storyFlags.taskDone ? character.story.taskComplete : "完成角色任务后解锁。"}</p>
        
        <h4>满级剧情</h4>
        <p>${progress.storyFlags.maxLevel ? character.story.maxLevel : "角色达到满级后解锁。"}</p>
      </div>
    </div>
  `;
}
function pickWeightedWorld(worldPool) {
  if (!Array.isArray(worldPool) || worldPool.length === 0) {
    return null;
  }

  let totalWeight = 0;
  for (const world of worldPool) {
    totalWeight += Number(world.travelWeight ?? 100);
  }

  if (totalWeight <= 0) {
    return worldPool[0] || null;
  }

  let roll = Math.random() * totalWeight;

  for (const world of worldPool) {
    roll -= Number(world.travelWeight ?? 100);
    if (roll <= 0) {
      return world;
    }
  }

  return worldPool[worldPool.length - 1] || null;
}
function startBattleByRandomWorld() {
  const unexplored = appState.db.worlds.filter(
    (world) => !appState.save.unlockedWorldIds.includes(world.id)
  );

  const pool = unexplored.length > 0 ? unexplored : appState.db.worlds;
  const world = pickWeightedWorld(pool);

  if (!world) return;
  startBattleByWorldId(world.id);
}
function startBattleByWorldId(worldId) {
  const world = getWorldById(worldId);
  const battlePartyIds = getBattlePartyCharacterIds()
    .filter((id) => appState.save.ownedCharacterIds.includes(id))
    .slice(0, MAX_BATTLE_PARTY_SIZE);

  if (battlePartyIds.length < MAX_BATTLE_PARTY_SIZE) {
    alert(`请先在战斗页选择满 ${MAX_BATTLE_PARTY_SIZE} 名出战角色。`);
    return;
  }

  const partyCharacters = battlePartyIds.map(getCharacterById).filter(Boolean);

  if (!world || partyCharacters.length < MAX_BATTLE_PARTY_SIZE) return;

  partyCharacters.forEach((character) => {
    const progress = getCharacterProgress(character.id);
    progress.taskProgress.battleCount += 1;
  });

  if (!appState.save.unlockedWorldIds.includes(world.id)) {
    appState.save.unlockedWorldIds.push(world.id);
  }

  appState.save.lastSelectedBattleCharacterId = battlePartyIds[0] || null;

  const enemyCount = rollEnemyCount();
  const enemies = [];
  
  const enemyLevelRange = Array.isArray(world.enemyLevelRange) && world.enemyLevelRange.length === 2
    ? world.enemyLevelRange
    : [1, 1];
  
  const minEnemyLevel = Math.max(1, Number(enemyLevelRange[0]) || 1);
  const maxEnemyLevel = Math.max(minEnemyLevel, Number(enemyLevelRange[1]) || minEnemyLevel);
  
  for (let i = 0; i < enemyCount; i += 1) {
    const enemyId = pickWeightedEnemyId(world.enemyPool);
    const enemyRaw = getCharacterById(enemyId);
    const enemyLevel = randomInt(minEnemyLevel, maxEnemyLevel);
  
    enemies.push(
      createCombatUnit(enemyRaw, enemyLevel, false, `${enemyId}_${Date.now()}_${i}`)
    );
  
    discoverCharacter(enemyId);
  }

  const partyUnits = partyCharacters.map((character) => {
    const progress = getCharacterProgress(character.id);
    return createCombatUnit(character, progress.level, true, character.id);
  });

  appState.battleResult = null;
  appState.selectedBattleEnemyPreviewIndex = null;
  appState.battle = {
    active: true,
    worldId: world.id,
    worldName: world.name,
    player: partyUnits[0],
    partyCharacterIds: partyCharacters.map((character) => character.id),
    partyUnits,
    currentPartyIndex: 0,
    fallenCharacterIds: [],
	potionUsesRemaining: BATTLE_POTION_MAX_USES,
    enemies,
    currentEnemyIndex: 0,
    logs: []
  };
appState.selectedBattleTab = "combat";
  pushBattleLog("system", `你穿越到了【${world.name}】。`);
  pushBattleLog("system", `本次遭遇了 ${enemyCount} 名敌人。`);
  pushBattleLog("system", `本次出战队伍：${partyCharacters.map((character, index) => `${index + 1}号位 ${character.name}`).join(" / ")}。`);
  pushBattleLog("system", `当前上场角色：${partyUnits[0].name}。`);

  const enemy = getCurrentEnemy();
  if (enemy && getCurrentSpeed(enemy) > getCurrentSpeed(appState.battle.player)) {
    pushBattleLog("warn", `${enemy.name} 速度更快，率先行动。`);
    enemyTurn();
  }

  saveGame();
  renderAll();
}

function createCombatUnit(rawCharacter, level, isPlayer, combatId) {
  const equipment = isPlayer ? getEquipmentById(getCharacterProgress(rawCharacter.id).equippedItemId) : null;
  const stats = getCalculatedStatsFromRaw(rawCharacter, level, equipment);

  return {
    id: combatId,
    raw: rawCharacter,
    name: rawCharacter.name,
    level,
    stats,
    currentHp: stats.maxHp,
    currentMp: stats.maxMp,
    hasActed: false,
    statuses: [],
    summon: null,
    nextCritBonus: 0
  };
}
function getBattlePartyUnitByIndex(index) {
  return appState.battle.partyUnits?.[index] || null;
}

function setCurrentBattlePartyIndex(index) {
  const nextUnit = getBattlePartyUnitByIndex(index);
  if (!nextUnit) return null;

  appState.battle.currentPartyIndex = index;
  appState.battle.player = nextUnit;
  return nextUnit;
}

function markBattleCharacterAsFallen(characterId) {
  if (!characterId) return;
  if (!appState.battle.fallenCharacterIds.includes(characterId)) {
    appState.battle.fallenCharacterIds.push(characterId);
  }
}

function getNextAvailableBattlePartyIndex() {
  const units = appState.battle.partyUnits || [];

  for (let i = 0; i < units.length; i += 1) {
    if (i === appState.battle.currentPartyIndex) continue;

    const unit = units[i];
    if (unit && unit.currentHp > 0) {
      return i;
    }
  }

  return -1;
}

function hasAvailableBattlePartyReserve() {
  return getNextAvailableBattlePartyIndex() !== -1;
}

function performBattlePartySwitch() {
  if (!appState.battle.active || !appState.battle.player) {
    return;
  }

  const currentPlayer = appState.battle.player;
  const nextIndex = getNextAvailableBattlePartyIndex();

  if (nextIndex === -1) {
    pushBattleLog("warn", "当前没有可换上的队友。");
    renderAll();
    return;
  }

  const nextUnit = setCurrentBattlePartyIndex(nextIndex);
  if (!nextUnit) return;

  pushBattleLog("system", `${currentPlayer.name} 主动撤下，${nextUnit.name} 替换上场。`);
  enemyTurn();
}
function useBattlePotion() {
  if (!appState.battle.active) {
    alert("当前没有进行中的战斗。");
    return;
  }

  const player = appState.battle.player;
  if (!player) return;

  if (checkSkipByControl(player, "good")) {
    endPlayerTurn();
    return;
  }

  if ((appState.battle.potionUsesRemaining || 0) <= 0) {
    pushBattleLog("warn", "本场战斗的药水已经用完了。");
    renderAll();
    return;
  }

  if (player.currentHp >= player.stats.maxHp) {
    pushBattleLog("warn", `${player.name} 当前生命值已满，不需要使用药水。`);
    renderAll();
    return;
  }

  const healAmount = Math.max(1, Math.floor(player.stats.maxHp * BATTLE_POTION_HEAL_RATIO));
  const actualHeal = healUnit(player, healAmount);

  appState.battle.potionUsesRemaining -= 1;

  pushBattleLog(
    "good",
    `${player.name} 使用了回血药水，恢复 ${actualHeal} 点生命值（剩余 ${appState.battle.potionUsesRemaining} 次）。`
  );

  endPlayerTurn();
}
function getBattleRewardRecipientIds() {
  const partyIds = Array.isArray(appState.battle.partyCharacterIds)
    ? appState.battle.partyCharacterIds
    : [];

  return partyIds.filter((id) => {
    if (!appState.save.ownedCharacterIds.includes(id)) {
      return false;
    }

    if (appState.battle.fallenCharacterIds.includes(id)) {
      return false;
    }

    const unit = (appState.battle.partyUnits || []).find((item) => item && item.id === id);
    return Boolean(unit && unit.currentHp > 0);
  });
}

function getBattleRewardSummaryText(expGain, recipientIds) {
  if (!recipientIds || recipientIds.length === 0) {
    return `${expGain}`;
  }

  if (recipientIds.length === 1) {
    return `${expGain}`;
  }

  return `${expGain}（每名存活队员）`;
}
function performPlayerBasicAttack() {
  if (!appState.battle.active) {
    alert("当前没有进行中的战斗。");
    return;
  }

  const player = appState.battle.player;
  const enemy = getCurrentEnemy();
  if (!enemy) return;

  if (checkSkipByControl(player, "good")) {
    endPlayerTurn();
    return;
  }

  const attackInfo = player.raw.basicAttack || { name: "普通攻击", multiplier: 1.0, mpGain: 5 };
  const result = calculateDamage(player, enemy, attackInfo.multiplier);
  
  enemy.currentHp -= result.damage;
  player.currentMp = Math.min(player.stats.maxMp, player.currentMp + (attackInfo.mpGain || 5));
  applyLifesteal(player, result.damage, "good");

  if (player.raw.passive?.type === "bonus_mp_on_basic") {
    player.currentMp = Math.min(player.stats.maxMp, player.currentMp + (player.raw.passive.value || 0));
  }

  pushBattleLog("good", `${player.name} 使用 ${attackInfo.name}，对 ${enemy.name} 造成 ${result.damage} 点伤害${result.isCrit ? "（暴击）" : ""}。`);

  if (enemy.currentHp <= 0) {
    enemy.currentHp = 0;
    enemy.defeated = true;
    if (!enemy.hasActed) {
      getCharacterProgress(player.id).taskProgress.firstStrikeWin += 1;
    }
    applyPassiveOnKill(player);
    pushBattleLog("good", `${enemy.name} 被击败了。`);
    handleEnemyDefeated(false);
    renderAll();
    return;
  }

  handleSummonAutoAttack(player, enemy, "good");
  if (enemy.currentHp <= 0) {
    enemy.currentHp = 0;
    enemy.defeated = true;
    pushBattleLog("good", `${enemy.name} 被召唤物击败了。`);
    handleEnemyDefeated(false);
    renderAll();
    return;
  }

  endPlayerTurn();
}

function usePlayerSkill(skillIndex) {
  if (!appState.battle.active) {
    alert("当前没有进行中的战斗。");
    return;
  }

  const player = appState.battle.player;
  const enemy = getCurrentEnemy();
  const skill = player.raw.skills?.[skillIndex];
  if (!enemy || !skill) return;

  if (checkSkipByControl(player, "good")) {
    endPlayerTurn();
    return;
  }

  if (player.currentMp < skill.mpCost) {
    pushBattleLog("warn", `${player.name} 的 MP 不足，无法使用 ${skill.name}。`);
    renderAll();
    return;
  }

  player.currentMp -= skill.mpCost;
  getCharacterProgress(player.id).taskProgress.skillUseCount += 1;

  executeSkill(player, enemy, skill, "good");

  if (enemy.currentHp <= 0) {
    enemy.currentHp = 0;
    enemy.defeated = true;
    if (!enemy.hasActed) {
      getCharacterProgress(player.id).taskProgress.firstStrikeWin += 1;
    }
    applyPassiveOnKill(player);
    pushBattleLog("good", `${enemy.name} 被击败了。`);
    handleEnemyDefeated(false);
    renderAll();
    return;
  }

  handleSummonAutoAttack(player, enemy, "good");
  if (enemy.currentHp <= 0) {
    enemy.currentHp = 0;
    enemy.defeated = true;
    pushBattleLog("good", `${enemy.name} 被召唤物击败了。`);
    handleEnemyDefeated(false);
    renderAll();
    return;
  }

  if (skill.type === "summon") {
    getCharacterProgress(player.id).taskProgress.summonCount += 1;
  }

  endPlayerTurn();
}

function executeSkill(user, target, skill, logType) {
  if (skill.type === "damage") {
    const result = calculateDamage(user, target, skill.multiplier);
    target.currentHp -= result.damage;
    pushBattleLog(logType, `${user.name} 使用 ${skill.name}，造成 ${result.damage} 点伤害${result.isCrit ? "（暴击）" : ""}。`);
    applyLifesteal(user, result.damage, logType);
    return;
  }
  if (skill.type === "capture_damage") {
    const result = calculateDamage(user, target, skill.multiplier);
    const captureResult = applyCaptureDamage(target, result.damage);
  
    if (captureResult.dealt > 0) {
      pushBattleLog(
        logType,
        `${user.name} 使用 ${skill.name}，造成 ${captureResult.dealt} 点伤害${result.isCrit ? "（暴击）" : ""}，并将 ${target.name} 压制到捕获血线。`
      );
      applyLifesteal(user, captureResult.dealt, logType);
    } else {
      pushBattleLog(
        logType,
        `${user.name} 使用 ${skill.name}，但 ${target.name} 已经处于可捕获血线，未继续造成致命伤害。`
      );
    }
    return;
  }
  if (skill.type === "heal") {
    const healAmount = Math.max(1, Math.floor(user.stats.maxHp * (skill.healPercent || 0)));
    const actualHeal = healUnit(user, healAmount);
    pushBattleLog(logType, `${user.name} 使用 ${skill.name}，恢复了 ${actualHeal} 点生命值。`);
    return;
  }
  
  if (skill.type === "damage_heal") {
    const result = calculateDamage(user, target, skill.multiplier);
    target.currentHp -= result.damage;
  
    const healAmount = Math.max(1, Math.floor(result.damage * (skill.healPercent || 0)));
    const actualHeal = healUnit(user, healAmount);
  
    pushBattleLog(
      logType,
      `${user.name} 使用 ${skill.name}，造成 ${result.damage} 点伤害${result.isCrit ? "（暴击）" : ""}，并恢复了 ${actualHeal} 点生命值。`
    );
  
    applyLifesteal(user, result.damage, logType);
    return;
  }

  if (skill.type === "damage_status") {
    const result = calculateDamage(user, target, skill.multiplier);
    target.currentHp -= result.damage;
    pushBattleLog(logType, `${user.name} 使用 ${skill.name}，造成 ${result.damage} 点伤害${result.isCrit ? "（暴击）" : ""}。`);
    applyLifesteal(user, result.damage, logType);
  
    if (Math.random() < (skill.chance || 0)) {
      addStatus(target, skill.status, skill.duration || 1, skill);
  
      let statusText = "异常";
      if (skill.status === "freeze") statusText = "冻结";
      else if (skill.status === "stun") statusText = "眩晕";
      else if (skill.status === "poison") statusText = "中毒";
  
      pushBattleLog(logType, `${target.name} 陷入了${statusText}。`);
    }
    return;
  }

  if (skill.type === "multi_hit") {
    let total = 0;
    let critCount = 0;
    for (let i = 0; i < (skill.hits || 2); i += 1) {
      const result = calculateDamage(user, target, skill.hitMultiplier || 0.75);
      total += result.damage;
      if (result.isCrit) critCount += 1;
    }
    target.currentHp -= total;
    pushBattleLog(logType, `${user.name} 使用 ${skill.name}，连续命中 ${skill.hits} 次，共造成 ${total} 点伤害${critCount > 0 ? `（暴击 ${critCount} 次）` : ""}。`);
    applyLifesteal(user, total, logType);
    return;
  }

  if (skill.type === "self_buff") {
    const statusType = `buff_${skill.stat}`;
    addStatus(user, statusType, skill.duration || 3, skill);
    if (skill.nextCritBonus) {
      user.nextCritBonus = (user.nextCritBonus || 0) + skill.nextCritBonus;
    }
    pushBattleLog(logType, `${user.name} 使用 ${skill.name}，提升了自身${getStatLabel(skill.stat)}。`);
    return;
  }

  if (skill.type === "target_debuff") {
    addStatus(target, "mark", skill.duration || 3, skill);
    pushBattleLog(logType, `${user.name} 使用 ${skill.name}，${target.name} 被标记了。`);
    return;
  }

  if (skill.type === "summon") {
    if (user.summon && user.summon.currentHp > 0) {
      pushBattleLog("warn", `${user.name} 的召唤物已经在场。`);
      return;
    }
  
    let summonConfig = null;
  
    if (Array.isArray(user.raw.summonPool) && user.raw.summonPool.length > 0) {
      summonConfig = user.raw.summonPool[Math.floor(Math.random() * user.raw.summonPool.length)];
    } else if (user.raw.summon) {
      summonConfig = user.raw.summon;
    }
  
    const summonRaw = {
      id: summonConfig?.id || skill.summonId,
      name: summonConfig?.name || "召唤物",
      portrait: summonConfig?.portrait || "",
      base: summonConfig?.base || { attack: 10, defense: 5, endurance: 8, speed: 12, crit: 3, mp: 0 },
      growth: { attack: 0, defense: 0, endurance: 0, speed: 0, crit: 0, mp: 0 },
      basicAttack: summonConfig?.basicAttack || { name: "召唤攻击", multiplier: 1.0, mpGain: 0 },
      skills: [],
      passive: null
    };
  
    user.summon = createCombatUnit(summonRaw, user.level, false, `${user.id}_summon`);
  
    if (summonConfig?.onSummonBuff === "attack") {
      addStatus(user, "buff_attack", summonConfig.buffDuration || 3, {
        multiplier: summonConfig.buffMultiplier || 1.5
      });
      pushBattleLog(logType, `${user.summon.name} 的力量影响了 ${user.name}，攻击提升。`);
    }
    
    if (summonConfig?.onSummonBuff === "defense") {
      addStatus(user, "buff_defense", summonConfig.buffDuration || 3, {
        multiplier: summonConfig.buffMultiplier || 1.25
      });
      pushBattleLog(logType, `${user.summon.name} 的存在守护了 ${user.name}，防御提升。`);
    }
  
    pushBattleLog(logType, `${user.name} 使用 ${skill.name}，召唤了 ${user.summon.name}。`);
    return;
  }
}
function enemyTurn() {
  if (!appState.battle.active) return;

  const player = appState.battle.player;
  const enemy = getCurrentEnemy();
  if (!player || !enemy) return;

  if (checkSkipByControl(enemy, "bad")) {
    tickStatuses(enemy, "bad");
  
    if (enemy.currentHp <= 0) {
      enemy.currentHp = 0;
      enemy.defeated = true;
      pushBattleLog("good", `${enemy.name} 因异常状态倒下了。`);
      handleEnemyDefeated(false);
      renderAll();
      return;
    }
  
    renderAll();
    return;
  }

  enemy.hasActed = true;

  const usableSkills = (enemy.raw.skills || []).filter((skill) => enemy.currentMp >= skill.mpCost);
  const useSkill = usableSkills.length > 0 && Math.random() < 0.45;

  if (useSkill) {
    const skill = usableSkills[Math.floor(Math.random() * usableSkills.length)];
    enemy.currentMp -= skill.mpCost;
    executeSkill(enemy, player, skill, "bad");
  } else {
    enemyBasicAttack();
  }

  if (player.currentHp <= 0) {
    player.currentHp = 0;
    handlePlayerDefeat(`${player.name} 倒下了，本次战斗失败。`);
    return;
  }

  handleSummonAutoAttack(enemy, player, "bad");

  if (player.currentHp <= 0) {
    player.currentHp = 0;
    handlePlayerDefeat(`${player.name} 倒下了，本次战斗失败。`);
    return;
  }

  tickStatuses(enemy, "bad");
  
  if (enemy.currentHp <= 0) {
    enemy.currentHp = 0;
    enemy.defeated = true;
    pushBattleLog("good", `${enemy.name} 因异常状态倒下了。`);
    handleEnemyDefeated(false);
    renderAll();
    return;
  }
  
  renderAll();
}

function enemyBasicAttack() {
  const player = appState.battle.player;
  const enemy = getCurrentEnemy();
  const attackInfo = enemy.raw.basicAttack || { name: "普通攻击", multiplier: 1.0, mpGain: 5 };
  const result = calculateDamage(enemy, player, attackInfo.multiplier);
  
  player.currentHp -= result.damage;
  enemy.currentMp = Math.min(enemy.stats.maxMp, enemy.currentMp + (attackInfo.mpGain || 5));
  applyLifesteal(enemy, result.damage, "bad");

  if (enemy.raw.passive?.type === "bonus_mp_on_basic") {
    enemy.currentMp = Math.min(enemy.stats.maxMp, enemy.currentMp + (enemy.raw.passive.value || 0));
  }

  pushBattleLog("bad", `${enemy.name} 使用 ${attackInfo.name}，对 ${player.name} 造成 ${result.damage} 点伤害${result.isCrit ? "（暴击）" : ""}。`);
}

function handleSummonAutoAttack(owner, target, logType) {
  if (!owner.summon || owner.summon.currentHp <= 0 || target.currentHp <= 0) return;

  const summon = owner.summon;
  const attackInfo = summon.raw.basicAttack || { name: "召唤攻击", multiplier: 1.0, mpGain: 0 };
  const result = calculateDamage(summon, target, attackInfo.multiplier || 1.0);
  target.currentHp -= result.damage;

  pushBattleLog(logType, `${summon.name} 追加攻击，对 ${target.name} 造成 ${result.damage} 点伤害${result.isCrit ? "（暴击）" : ""}。`);
  applyLifesteal(summon, result.damage, logType);

  if (
    attackInfo.status &&
    target.currentHp > 0 &&
    Math.random() < (attackInfo.chance || 0)
  ) {
    addStatus(target, attackInfo.status, attackInfo.duration || 1, attackInfo);

    let statusText = "异常";
    if (attackInfo.status === "freeze") statusText = "冻结";
    else if (attackInfo.status === "stun") statusText = "眩晕";
    else if (attackInfo.status === "poison") statusText = "中毒";

    pushBattleLog(logType, `${target.name} 因 ${summon.name} 的攻击陷入了${statusText}。`);
  }
}

function endPlayerTurn() {
  tickStatuses(appState.battle.player, "good");

  if (appState.battle.player.currentHp <= 0) {
    appState.battle.player.currentHp = 0;
    handlePlayerDefeat(
      `${appState.battle.player.name} 因异常状态倒下了，本次战斗失败。`,
      { continueEnemyTurnOnSwitch: true }
    );
    return;
  }

  if (!appState.battle.active) {
    renderAll();
    return;
  }

  const enemy = getCurrentEnemy();
  if (enemy && enemy.currentHp > 0) {
    enemyTurn();
  } else {
    renderAll();
  }
}

function checkSkipByControl(unit, logType) {
  const freeze = getStatus(unit, "freeze");
  if (freeze) {
    const thawChance = freeze.data.thawChance || 0.2;

    if (Math.random() < thawChance) {
      unit.statuses = unit.statuses.filter((status) => status !== freeze);
      pushBattleLog(logType, `${unit.name} 从冻结状态中挣脱了。`);
    } else {
      pushBattleLog(logType, `${unit.name} 被冻结，无法行动。`);
      return true;
    }
  }

  const stun = getStatus(unit, "stun");
  if (stun) {
    const skipChance = stun.data.skipChance || 0.25;

    if (Math.random() < skipChance) {
      pushBattleLog(logType, `${unit.name} 处于眩晕状态，行动失败。`);
      return true;
    }
  }

  return false;
}

function addStatus(unit, type, duration, sourceSkill) {
  const statusData = { ...(sourceSkill || {}) };
  let finalDuration = duration || 1;

  if (type === "poison") {
    finalDuration = duration || 3;
  }

  if (type === "freeze") {
    finalDuration = Math.min(duration || 3, 3);
    statusData.thawChance = statusData.thawChance || 0.2;
  }

  if (type === "stun") {
    finalDuration = duration || 3;
    statusData.skipChance = statusData.skipChance || 0.25;
    statusData.speedMultiplier = statusData.speedMultiplier || 0.75;
  }

  if (type === "mark") {
    finalDuration = duration || 3;
  }

  if (type === "buff_attack") {
    finalDuration = duration || 3;
    statusData.multiplier = statusData.multiplier || 1.5;
  }

  if (type === "buff_defense") {
    finalDuration = duration || 3;
    statusData.multiplier = statusData.multiplier || 1.25;
  }

  if (type === "buff_speed") {
    finalDuration = duration || 3;
    statusData.multiplier = statusData.multiplier || 1.25;
  }

  const existing = unit.statuses.find((status) => status.type === type);

  if (existing) {
    existing.duration = Math.max(existing.duration, finalDuration);
    existing.data = { ...existing.data, ...statusData };
  } else {
    unit.statuses.push({
      type,
      duration: finalDuration,
      data: statusData
    });
  }
}

function tickStatuses(unit, logType = "system") {
  if (!unit) return;

  unit.statuses.forEach((status) => {
    if (status.type === "poison") {
      const poisonDamage = Math.max(1, Math.floor(unit.stats.maxHp * 0.04));
      unit.currentHp = Math.max(0, unit.currentHp - poisonDamage);
      pushBattleLog(logType, `${unit.name} 因中毒受到 ${poisonDamage} 点伤害。`);
    }
  });

  unit.statuses = unit.statuses
    .map((status) => ({ ...status, duration: status.duration - 1 }))
    .filter((status) => status.duration > 0);

  unit.nextCritBonus = 0;
}

function removeOneTurnStatus(unit, type) {
  const status = unit.statuses.find((item) => item.type === type);
  if (!status) return;
  status.duration = 0;
  unit.statuses = unit.statuses.filter((item) => item.duration > 0);
}

function hasStatus(unit, type) {
  return unit.statuses.some((status) => status.type === type);
}

function getStatus(unit, type) {
  return unit.statuses.find((status) => status.type === type) || null;
}

function applyPassiveOnKill(unit) {
  const passive = unit.raw.passive;
  if (!passive) return;

  if (passive.type === "heal_on_kill") {
    const healAmount = Math.floor(unit.stats.maxHp * (passive.healPercent || 0));
    unit.currentHp = Math.min(unit.stats.maxHp, unit.currentHp + healAmount);
    pushBattleLog("good", `${unit.name} 的被动效果触发，恢复了 ${healAmount} 点生命值。`);
  }
}

function handleEnemyDefeated(byCapture) {
  const currentIndex = appState.battle.currentEnemyIndex;
  const nextIndex = currentIndex + 1;

  if (nextIndex < appState.battle.enemies.length) {
    appState.battle.currentEnemyIndex = nextIndex;
    const nextEnemy = getCurrentEnemy();

    if (nextEnemy && getCurrentSpeed(nextEnemy) > getCurrentSpeed(appState.battle.player)) {
      pushBattleLog("warn", `下一名敌人上场：${nextEnemy.name}，并率先行动。`);
      enemyTurn();
    } else {
      pushBattleLog("system", `下一名敌人上场：${nextEnemy.name}。`);
    }
    return;
  }

  const worldId = appState.battle.worldId;
  const rewardRecipientIds = getBattleRewardRecipientIds();

  rewardRecipientIds.forEach((characterId) => {
    const progress = getCharacterProgress(characterId);
    if (!progress) return;
    progress.taskProgress.worldWins[worldId] = (progress.taskProgress.worldWins[worldId] || 0) + 1;
    updateTaskFlags(characterId);
  });

  const expGain = appState.battle.enemies.length === 1 ? 30 : appState.battle.enemies.length === 2 ? 70 : 120;
  const expResults = rewardRecipientIds.map((characterId) => {
    const expResult = gainExpToCharacter(characterId, expGain);
    return {
      characterId,
      ...expResult
    };
  });

  const droppedEquipment = grantDroppedEquipment(
    pickBattleDropEquipment(appState.battle.worldId)
  );

  const rewardNames = rewardRecipientIds.map((id) => getCharacterName(id)).filter(Boolean);
  const levelUpSummaries = expResults
    .filter((item) => item.leveledUp)
    .map((item) => `${getCharacterName(item.characterId)}：Lv.${item.oldLevel} → Lv.${item.newLevel}`);

  pushBattleLog(
    "good",
    `战斗胜利！${byCapture ? "你完成了本次捕获。" : "你击败了所有敌人。"} ${rewardNames.length > 0 ? `${rewardNames.join(" / ")} ` : ""}获得 ${expGain} 经验${rewardRecipientIds.length > 1 ? "（每人）" : ""}。`
  );

  levelUpSummaries.forEach((text) => {
    pushBattleLog("good", text);
  });

  if (droppedEquipment) {
    pushBattleLog("good", `你获得了装备：${droppedEquipment.name}。`);
    pushNotice(`获得新装备：${droppedEquipment.name}`, "success");
  }

  setBattleResult({
    title: byCapture ? "捕获成功" : "战斗胜利",
    subtitle: `${rewardNames.length > 0 ? rewardNames.join(" / ") : "队伍"} 在【${appState.battle.worldName}】完成了本场战斗`,
    expGainText: getBattleRewardSummaryText(expGain, rewardRecipientIds),
    levelUpSummary: levelUpSummaries.join("；"),
    droppedEquipmentName: droppedEquipment ? droppedEquipment.name : ""
  });

  appState.battle.active = false;
  saveGame();
}
function gainCharacterByCapture(capturedTarget) {
  const characterId =
    typeof capturedTarget === "string"
      ? capturedTarget
      : capturedTarget?.raw?.id;

  const capturedLevel = Math.max(
    1,
    Math.min(
      100,
      typeof capturedTarget === "string"
        ? 1
        : Number(capturedTarget?.level) || 1
    )
  );

  if (!characterId) return;

  const capturer = getCharacterProgress(appState.battle.player.id);
  capturer.taskProgress.captureCount += 1;
  updateTaskFlags(appState.battle.player.id);

  const alreadyOwned = appState.save.ownedCharacterIds.includes(characterId);

  if (alreadyOwned) {
    const progress = getCharacterProgress(characterId);
  
    if (capturedLevel > progress.level) {
      const oldLevel = progress.level;
      progress.level = Math.min(100, progress.level + 1);
      progress.exp = 0;
  
      if (progress.level >= 100) {
        progress.level = 100;
        progress.storyFlags.maxLevel = true;
      }
  
      progress.storyFlags.firstMeet = true;
      updateTaskFlags(characterId);
      saveGame();
  
      pushBattleLog(
        "system",
        `${getCharacterName(characterId)} 已拥有，但本次捕获等级更高，已从 Lv.${oldLevel} 提升到 Lv.${progress.level}。`
      );
      return;
    }
  
    gainExpToCharacter(characterId, 50);
    pushBattleLog("system", `${getCharacterName(characterId)} 已拥有，已自动转化为 50 经验。`);
    return;
  }

  appState.save.ownedCharacterIds.push(characterId);
  discoverCharacter(characterId);

  if (!appState.save.characterProgress[characterId]) {
    appState.save.characterProgress[characterId] = createDefaultCharacterProgress(true);
  }

  const progress = appState.save.characterProgress[characterId];
  progress.level = capturedLevel;
  progress.exp = 0;
  progress.storyFlags.firstMeet = true;

  if (progress.level >= 100) {
    progress.level = 100;
    progress.storyFlags.maxLevel = true;
  }

  updateTaskFlags(characterId);
  saveGame();

  pushBattleLog("system", `${getCharacterName(characterId)} 以 Lv.${capturedLevel} 加入了你的仓库。`);
}

function gainExpToCharacter(characterId, amount) {
  const progress = getCharacterProgress(characterId);
  const oldLevel = progress.level;

  progress.exp += amount;

  while (progress.level < 100) {
    const need = getNextLevelExp(progress.level);
    if (progress.exp < need) break;
    progress.exp -= need;
    progress.level += 1;
  }

  if (progress.level >= 100) {
    progress.level = 100;
    progress.storyFlags.maxLevel = true;
  }

  updateTaskFlags(characterId);
  saveGame();

  return {
    oldLevel,
    newLevel: progress.level,
    leveledUp: progress.level > oldLevel
  };
}

function updateTaskFlags(characterId) {
  const character = getCharacterById(characterId);
  const progress = getCharacterProgress(characterId);
  if (!character || !progress) return;

  const oldTaskDone = progress.storyFlags.taskDone;
  const oldMaxLevel = progress.storyFlags.maxLevel;

  const task = character.task;
  let done = false;

  if (task.type === "battle_count") {
    done = progress.taskProgress.battleCount >= task.target;
  } else if (task.type === "world_win_count") {
    const totalWorldWins = Object.values(progress.taskProgress.worldWins).reduce((a, b) => a + b, 0);
    done = totalWorldWins >= task.target;
  } else if (task.type === "capture_count") {
    done = progress.taskProgress.captureCount >= task.target;
  } else if (task.type === "skill_use_count") {
    done = progress.taskProgress.skillUseCount >= task.target;
  } else if (task.type === "summon_count") {
    done = progress.taskProgress.summonCount >= task.target;
  } else if (task.type === "first_strike_win") {
    done = progress.taskProgress.firstStrikeWin >= task.target;
  }

  if (done) {
    progress.storyFlags.taskDone = true;
  }

  if (!oldTaskDone && progress.storyFlags.taskDone) {
    pushNotice(`${character.name} 的角色任务已完成，任务剧情已解锁`, "success");
    pushBattleLog("good", `${character.name} 的角色任务已完成，任务剧情已解锁。`);
  }

  if (!oldMaxLevel && progress.level >= 100) {
    progress.storyFlags.maxLevel = true;
    pushNotice(`${character.name} 已满级，满级剧情已解锁`, "success");
    pushBattleLog("good", `${character.name} 已满级，满级剧情已解锁。`);
  }
}

function attemptCapture() {
  if (!appState.battle.active) {
    alert("当前没有进行中的战斗。");
    return;
  }

  const player = appState.battle.player;
  const enemy = getCurrentEnemy();
  if (!enemy) return;

  if (checkSkipByControl(player, "good")) {
    endPlayerTurn();
    return;
  }

  const conditionCheck = checkSpecialCaptureCondition(enemy);
  if (!conditionCheck.ok) {
    pushBattleLog("warn", `无法捕获 ${enemy.name}：${conditionCheck.reason}`);
    renderAll();
    return;
  }

  const chance = getCaptureChance(enemy);
  const roll = Math.random() * 100;

  pushBattleLog("system", `${player.name} 对 ${enemy.name} 发起了捕获。成功率 ${chance.toFixed(1)}%。`);

  if (roll <= chance) {
    enemy.currentHp = 0;
    enemy.defeated = true;
    pushBattleLog("good", `捕获成功！你获得了 ${enemy.name}。`);
    gainCharacterByCapture(enemy);
    handleEnemyDefeated(true);
    renderAll();
    return;
  }

  pushBattleLog("bad", `捕获失败，${enemy.name} 挣脱了。`);
  endPlayerTurn();
}
function getCaptureHpThreshold(enemy) {
  const hpBelow = enemy?.raw?.captureCondition?.hpBelow;

  if (typeof hpBelow === "number") {
    return Math.max(0.01, Math.min(1, hpBelow));
  }

  return 0.4;
}

function getScaledCaptureChance(enemy, minChance = 10, maxChance = 50) {
  const hpRatio = enemy.currentHp / enemy.stats.maxHp;
  const threshold = getCaptureHpThreshold(enemy);

  if (hpRatio > threshold) {
    return 0;
  }

  const progress = (threshold - hpRatio) / threshold;
  const clampedProgress = Math.max(0, Math.min(1, progress));

  return minChance + (maxChance - minChance) * clampedProgress;
}
function getCaptureChance(enemy) {
  let chance = getScaledCaptureChance(enemy, 10, 50);

  const mark = getStatus(enemy, "mark");
  if (mark) {
    chance += mark.data.captureBonus || 0;
  }

  const playerId = appState.battle.player?.id;
  chance += getCaptureBonusFromEquipment(playerId, enemy);

  return Math.min(chance, 90);
}

function checkSpecialCaptureCondition(enemy) {
  const condition = enemy.raw.captureCondition || {};
  const playerId = appState.battle.player?.id;
  const hpRatio = enemy.currentHp / enemy.stats.maxHp;

  const requiredTag = getRequiredCaptureTag(condition);
  const hpThreshold = getCaptureHpThreshold(enemy);
  const requireEnemyActed = Boolean(condition.requireEnemyActed);

  if (requiredTag && !hasCapturePermissionForEnemy(playerId, enemy, requiredTag)) {
    return {
      ok: false,
      reason: `需要装备可捕获【${getCaptureTagLabel(requiredTag)}】目标的装备。`
    };
  }

  if (requireEnemyActed && !enemy.hasActed) {
    return {
      ok: false,
      reason: `${enemy.name} 需要先行动过至少 1 次。`
    };
  }

  if (hpRatio > hpThreshold) {
    return {
      ok: false,
      reason: `${enemy.name} 需要生命值低于 ${Math.floor(hpThreshold * 100)}%。`
    };
  }

  return { ok: true, reason: "" };
}
function getBattleCaptureRequirementHtml(enemy) {
  if (!enemy) return "";

  const condition = enemy.raw.captureCondition || {};
  const playerId = appState.battle.player?.id;
  const hpRatio = enemy.currentHp / enemy.stats.maxHp;

  const requiredTag = getRequiredCaptureTag(condition);
  const hpThreshold = getCaptureHpThreshold(enemy);
  const requireEnemyActed = Boolean(condition.requireEnemyActed);
  const currentChance = getCaptureChance(enemy);
  const conditionCheck = checkSpecialCaptureCondition(enemy);
  const bonus = getCaptureBonusFromEquipment(playerId, enemy);

  const tags = [];

  const hpOk = hpRatio <= hpThreshold;
  tags.push(
    `<span class="tag ${hpOk ? "tag--ok" : "tag--bad"}">${hpOk ? "已满足" : "未满足"}：生命值 ≤ ${Math.floor(hpThreshold * 100)}%</span>`
  );

  if (requiredTag) {
    const ok = hasCapturePermissionForEnemy(playerId, enemy, requiredTag);
    tags.push(
      `<span class="tag ${ok ? "tag--ok" : "tag--bad"}">${ok ? "已满足" : "未满足"}：${getCaptureTagLabel(requiredTag)}捕获权限</span>`
    );
  }

  if (requireEnemyActed) {
    tags.push(
      `<span class="tag ${enemy.hasActed ? "tag--ok" : "tag--bad"}">${enemy.hasActed ? "已满足" : "未满足"}：目标先行动 1 次</span>`
    );
  }

  if (bonus > 0) {
    tags.push(`<span class="tag tag--info">装备捕获加成 +${bonus}%</span>`);
  }

  tags.push(
    `<span class="tag ${conditionCheck.ok ? "tag--ok" : "tag--neutral"}">${conditionCheck.ok ? `当前成功率 ${currentChance.toFixed(1)}%` : "未满足捕获条件"}</span>`
  );

  return `
    <div class="battle-capture-box">
      <div class="battle-capture-box__title">捕获条件</div>
      <div class="battle-capture-box__tags">
        ${tags.join("")}
      </div>
    </div>
  `;
}
function calculateDamage(attacker, defender, multiplier) {
  const atkStat = getCurrentAttack(attacker);
  const defStat = getCurrentDefense(defender);
  const base = atkStat * multiplier - defStat * 0.45;
  const critRate = getCurrentCrit(attacker);
  const isCrit = Math.random() * 100 < critRate;
  let damage = Math.max(1, Math.floor(base));

  const lowHpPassive = defender.raw.passive;
  if (
    lowHpPassive &&
    lowHpPassive.type === "low_hp_damage_reduction" &&
    defender.currentHp / defender.stats.maxHp <= (lowHpPassive.threshold || 0)
  ) {
    damage = Math.floor(damage * (1 - (lowHpPassive.reduction || 0)));
  }

  const mark = getStatus(defender, "mark");
  if (mark) {
    damage = Math.floor(damage * (mark.data.damageTakenMultiplier || 1));
  }

  if (
    attacker.raw.passive &&
    attacker.raw.passive.type === "bonus_damage_on_low_hp_target" &&
    defender.currentHp / defender.stats.maxHp <= (attacker.raw.passive.threshold || 0)
  ) {
    damage = Math.floor(damage * (1 + (attacker.raw.passive.bonus || 0)));
  }

  if (
    attacker.raw.passive &&
    attacker.raw.passive.type === "bonus_damage_if_faster" &&
    getCurrentSpeed(attacker) > getCurrentSpeed(defender)
  ) {
    damage = Math.floor(damage * (1 + (attacker.raw.passive.bonus || 0)));
  }

  if (
    attacker.raw.passive &&
    attacker.raw.passive.type === "bonus_damage_when_summon_alive" &&
    attacker.summon &&
    attacker.summon.currentHp > 0
  ) {
    damage = Math.floor(damage * (1 + (attacker.raw.passive.bonus || 0)));
  }

  if (isCrit) {
    damage = Math.floor(damage * 1.5);
  }

  return { damage: Math.max(1, damage), isCrit };
}
function applyCaptureDamage(target, damage) {
  if (!target || damage <= 0) {
    return { dealt: 0, floorHp: 1, preserved: false };
  }

  const condition = target.raw?.captureCondition || null;

  let floorHp = 1;
  if (condition && typeof condition.hpBelow === "number") {
    floorHp = Math.max(1, Math.floor(target.stats.maxHp * condition.hpBelow));
  }

  const maxDealt = Math.max(0, target.currentHp - floorHp);
  const dealt = Math.min(damage, maxDealt);

  target.currentHp -= dealt;

  return {
    dealt,
    floorHp,
    preserved: target.currentHp <= floorHp
  };
}
function healUnit(unit, amount) {
  if (!unit || amount <= 0) return 0;
  const before = unit.currentHp;
  unit.currentHp = Math.min(unit.stats.maxHp, unit.currentHp + amount);
  return unit.currentHp - before;
}

function applyLifesteal(attacker, damage, logType) {
  const passive = attacker?.raw?.passive;
  if (!passive || passive.type !== "lifesteal") return 0;
  if (!damage || damage <= 0) return 0;

  const healAmount = Math.max(1, Math.floor(damage * (passive.value || 0)));
  const actualHeal = healUnit(attacker, healAmount);

  if (actualHeal > 0) {
    pushBattleLog(logType, `${attacker.name} 触发了吸血效果，恢复了 ${actualHeal} 点生命值。`);
  }

  return actualHeal;
}
function getCurrentAttack(unit) {
  let value = unit.stats.attack;
  const buff = getStatus(unit, "buff_attack");
  if (buff) {
    value = Math.floor(value * (buff.data.multiplier || 1));
  }
  return value;
}

function getCurrentDefense(unit) {
  let value = unit.stats.defense;
  const buff = getStatus(unit, "buff_defense");
  if (buff) {
    value = Math.floor(value * (buff.data.multiplier || 1));
  }
  return value;
}

function getCurrentSpeed(unit) {
  let value = unit.stats.speed;

  const speedBuff = getStatus(unit, "buff_speed");
  if (speedBuff) {
    value = Math.floor(value * (speedBuff.data.multiplier || 1));
  }

  const stun = getStatus(unit, "stun");
  if (stun) {
    value = Math.floor(value * (stun.data.speedMultiplier || 0.75));
  }

  return Math.max(1, value);
}

function getCurrentCrit(unit) {
  let value = unit.stats.crit + (unit.nextCritBonus || 0);
  return Number(value.toFixed(2));
}

function getStatLabel(stat) {
  if (stat === "attack") return "攻击";
  if (stat === "defense") return "防御";
  if (stat === "speed") return "速度";
  return stat;
}
function pickWeightedEnemyId(enemyPool) {
  if (!Array.isArray(enemyPool) || enemyPool.length === 0) {
    return null;
  }

  if (typeof enemyPool[0] === "string") {
    return enemyPool[Math.floor(Math.random() * enemyPool.length)];
  }

  let totalWeight = 0;
  for (const item of enemyPool) {
    totalWeight += Number(item.weight || 0);
  }

  if (totalWeight <= 0) {
    return enemyPool[0]?.id || null;
  }

  let roll = Math.random() * totalWeight;

  for (const item of enemyPool) {
    roll -= Number(item.weight || 0);
    if (roll <= 0) {
      return item.id;
    }
  }

  return enemyPool[enemyPool.length - 1]?.id || null;
}
function pickBattleDropEquipment(worldId) {
  const world = getWorldById(worldId);
  if (!world) return null;

  if (
    worldId === "world_re_zero" &&
    !appState.save.inventoryEquipmentIds.includes("witch_tea_party")
  ) {
    const rareRoll = Math.random() * 100;
    if (rareRoll < 3) {
      return getEquipmentById("witch_tea_party");
    }
  }

  const dropPool = Array.isArray(world.dropPool) ? world.dropPool : [];
  if (dropPool.length === 0) return null;

  const notOwnedPool = dropPool.filter((item) => {
    return !appState.save.inventoryEquipmentIds.includes(item.id);
  });

  if (notOwnedPool.length === 0) return null;

  const roll = Math.random() * 100;
  if (roll > 45) return null;

  const pickedId = pickWeightedEnemyId(notOwnedPool);
  if (!pickedId) return null;

  return getEquipmentById(pickedId);
}

function grantDroppedEquipment(equipment) {
  if (!equipment) return null;
  if (appState.save.inventoryEquipmentIds.includes(equipment.id)) return null;

  appState.save.inventoryEquipmentIds.push(equipment.id);
  return equipment;
}
function rollEnemyCount() {
  const roll = Math.random() * 100;
  if (roll < 35) return 1;
  if (roll < 75) return 2;
  return 3;
}

function randomInt(min, max) {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

function discoverCharacter(characterId) {
  if (!appState.save.discoveredCharacterIds.includes(characterId)) {
    appState.save.discoveredCharacterIds.push(characterId);
  }
}

function getCurrentEnemy() {
  if (!appState.battle.active) return null;
  return appState.battle.enemies[appState.battle.currentEnemyIndex] || null;
}

function pushBattleLog(type, text) {
  if (!appState.battle.logs) {
    appState.battle.logs = [];
  }

  appState.battle.logs.push({ type, text });

  renderBattleQuickLog();
  renderBattleLog();
}

function getNextLevelExp(level) {
  return 30 + level * 12;
}
function getExpProgressInfo(characterId) {
  const progress = getCharacterProgress(characterId);

  if (progress.level >= 100) {
    return {
      level: 100,
      exp: progress.exp,
      need: 0,
      percent: 100,
      isMax: true
    };
  }

  const need = getNextLevelExp(progress.level);
  const percent = Math.max(0, Math.min(100, (progress.exp / need) * 100));

  return {
    level: progress.level,
    exp: progress.exp,
    need,
    percent,
    isMax: false
  };
}

function getExpBarHtml(progressInfo) {
  if (progressInfo.isMax) {
    return `
      <div class="exp-block">
        <div class="exp-block__label">经验</div>
        <div class="exp-block__text">已满级</div>
        <div class="resource-bar">
          <div class="resource-fill resource-fill--exp" style="width:100%"></div>
        </div>
      </div>
    `;
  }

  return `
    <div class="exp-block">
      <div class="exp-block__label">经验</div>
      <div class="exp-block__text">${progressInfo.exp} / ${progressInfo.need}</div>
      <div class="resource-bar">
        <div class="resource-fill resource-fill--exp" style="width:${progressInfo.percent}%"></div>
      </div>
    </div>
  `;
}
function getTaskProgressInfo(characterId) {
  const character = getCharacterById(characterId);
  const progress = getCharacterProgress(characterId);
  if (!character || !progress || !character.task) {
    return { current: 0, target: 0, percent: 0, text: "无任务" };
  }

  const task = character.task;
  let current = 0;

  if (task.type === "battle_count") {
    current = progress.taskProgress.battleCount || 0;
  } else if (task.type === "world_win_count") {
    current = Object.values(progress.taskProgress.worldWins || {}).reduce((a, b) => a + b, 0);
  } else if (task.type === "capture_count") {
    current = progress.taskProgress.captureCount || 0;
  } else if (task.type === "skill_use_count") {
    current = progress.taskProgress.skillUseCount || 0;
  } else if (task.type === "summon_count") {
    current = progress.taskProgress.summonCount || 0;
  } else if (task.type === "first_strike_win") {
    current = progress.taskProgress.firstStrikeWin || 0;
  }

  const target = task.target || 0;
  const safeCurrent = Math.min(current, target);
  const percent = target > 0 ? Math.max(0, Math.min(100, (safeCurrent / target) * 100)) : 0;

  return {
    current,
    target,
    percent,
    text: `${safeCurrent} / ${target}`
  };
}

function getTaskProgressHtml(taskInfo) {
  return `
    <div class="task-progress-block">
      <div class="task-progress-block__label">当前进度</div>
      <div class="task-progress-block__text">${taskInfo.text}</div>
      <div class="resource-bar">
        <div class="resource-fill resource-fill--task" style="width:${taskInfo.percent}%"></div>
      </div>
    </div>
  `;
}
function getCalculatedStats(characterId) {
  const character = getCharacterById(characterId);
  const progress = getCharacterProgress(characterId);
  const equipment = getEquipmentById(progress.equippedItemId);
  return getCalculatedStatsFromRaw(character, progress.level, equipment);
}

function getCalculatedStatsFromRaw(character, level, equipment) {
  const mods = getEquipmentModifiers(equipment);
  const atk = Math.floor(character.base.attack + (level - 1) * character.growth.attack + mods.attack);
  const def = Math.floor(character.base.defense + (level - 1) * character.growth.defense + mods.defense);
  const end = Math.floor(character.base.endurance + (level - 1) * character.growth.endurance + mods.endurance);
  const spd = Math.floor(character.base.speed + (level - 1) * character.growth.speed + mods.speed);
  const crit = Number((character.base.crit + (level - 1) * character.growth.crit + mods.crit).toFixed(2));
  const maxHp = Math.floor(80 + end * 12 + level * 8 + mods.hp);
  const maxMp = Math.floor(30 + character.base.mp + (level - 1) * character.growth.mp + mods.mp);

  return {
    attack: atk,
    defense: def,
    endurance: end,
    speed: spd,
    crit,
    maxHp,
    maxMp
  };
}

function getEquipmentModifiers(item) {
  const mods = { attack: 0, defense: 0, endurance: 0, speed: 0, crit: 0, hp: 0, mp: 0 };
  if (!item || !item.effects) return mods;

  item.effects.forEach((effect) => {
    const num = Number((effect.match(/[-+]?\d+(\.\d+)?/) || ["0"])[0]);

    if (effect.includes("攻击")) mods.attack += num;
    if (effect.includes("防御")) mods.defense += num;
    if (effect.includes("速度")) mods.speed += num;
    if (effect.includes("暴击率")) mods.crit += num;
    if (effect.includes("HP")) mods.hp += num;
    if (effect.includes("MP")) mods.mp += num;
    if (effect.includes("耐力")) mods.endurance += num;
  });

  return mods;
}

function getResourceHtml(label, value, max, type) {
  const safeValue = Math.max(0, Math.floor(value));
  const safeMax = Math.max(1, Math.floor(max));
  const percent = Math.max(0, Math.min(100, (safeValue / safeMax) * 100));
  const fillClass = type === "hp" ? "resource-fill--hp" : "resource-fill--mp";

  return `
    <div class="resource-line">
      <div class="resource-label">${label}：${safeValue} / ${safeMax}</div>
      <div class="resource-bar">
        <div class="resource-fill ${fillClass}" style="width:${percent}%"></div>
      </div>
    </div>
  `;
}

function getPortraitHtml(character, size = "small") {
  const hasPortrait = Boolean(character?.portrait);
  const largeClass = size === "large" ? " portrait-box--large" : "";
  const fallbackText = size === "large" ? "暂无立绘" : "无图";

  if (!hasPortrait) {
    return `<div class="portrait-box${largeClass}"><div class="portrait-fallback">${fallbackText}</div></div>`;
  }

  return `
    <div class="portrait-box${largeClass}">
      <img class="portrait-img" src="${character.portrait}" alt="${character.name}" loading="lazy"
        onerror="this.outerHTML='<div class=&quot;portrait-fallback&quot;>暂无立绘</div>'" />
    </div>
  `;
}

function getOwnedCharacters() {
  return appState.save.ownedCharacterIds.map(getCharacterById).filter(Boolean);
}

function getCharacterProgress(characterId) {
  return appState.save.characterProgress[characterId] || createDefaultCharacterProgress(false);
}

function getCharacterById(id) {
  return appState.db.characters.find((character) => character.id === id) || null;
}

function getCharacterName(id) {
  return getCharacterById(id)?.name || "未知角色";
}

function getWorldById(id) {
  return appState.db.worlds.find((world) => world.id === id) || null;
}
function getCaptureTagLabel(tag) {
  const map = {
    shadow: "影系",
    spirit: "灵体系",
    hunter: "追猎系",
    guard: "守卫系",
    witch: "魔女系"
  };
  return map[tag] || tag;
}

function getEquippedSpecialEffects(characterId) {
  if (!characterId) return [];
  const progress = getCharacterProgress(characterId);
  const equipment = getEquipmentById(progress.equippedItemId);
  return Array.isArray(equipment?.specialEffects) ? equipment.specialEffects : [];
}

function enemyHasCaptureTag(enemy, tag) {
  return Array.isArray(enemy?.raw?.captureTags) && enemy.raw.captureTags.includes(tag);
}

function getRequiredCaptureTag(condition) {
  if (!condition) return null;
  return condition.requiredCaptureTag || null;
}

function hasCapturePermissionForEnemy(characterId, enemy, requiredTag) {
  if (!requiredTag) return true;

  const specialEffects = getEquippedSpecialEffects(characterId);
  return specialEffects.some((effect) => {
    return effect.type === "capture_permission" && effect.tag === requiredTag;
  });
}

function getCaptureBonusFromEquipment(characterId, enemy) {
  const specialEffects = getEquippedSpecialEffects(characterId);

  return specialEffects.reduce((total, effect) => {
    if (effect.type !== "capture_bonus") return total;
    if (!enemyHasCaptureTag(enemy, effect.tag)) return total;
    return total + Number(effect.value || 0);
  }, 0);
}
function getSpecialEffectText(effect) {
  if (!effect) return "";

  if (effect.type === "capture_permission") {
    return `可捕获${getCaptureTagLabel(effect.tag)}目标`;
  }

  if (effect.type === "capture_bonus") {
    return `对${getCaptureTagLabel(effect.tag)}目标捕获率 +${effect.value}%`;
  }

  return "";
}
function getEquipmentOwnerId(equipmentId) {
  if (!equipmentId) return null;

  for (const characterId of appState.save.ownedCharacterIds) {
    const progress = getCharacterProgress(characterId);
    if (progress.equippedItemId === equipmentId) {
      return characterId;
    }
  }

  return null;
}

function equipItemToCharacter(characterId, equipmentId) {
  const targetProgress = getCharacterProgress(characterId);
  const currentOwnerId = getEquipmentOwnerId(equipmentId);

  if (currentOwnerId && currentOwnerId !== characterId) {
    const ownerProgress = getCharacterProgress(currentOwnerId);
    ownerProgress.equippedItemId = null;
  }

  if (targetProgress.equippedItemId && targetProgress.equippedItemId !== equipmentId) {
    targetProgress.equippedItemId = null;
  }

  targetProgress.equippedItemId = equipmentId;
  saveGame();
  renderEnhanceView();
  renderBattleView();
}

function unequipItemFromCharacter(characterId) {
  const progress = getCharacterProgress(characterId);
  progress.equippedItemId = null;
  saveGame();
  renderEnhanceView();
  renderBattleView();
}
function getEquipmentById(id) {
  return appState.db.equipments.find((item) => item.id === id) || null;
}