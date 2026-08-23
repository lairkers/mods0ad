Trigger.prototype.KingInTheNorth_IsNorthernEntity = function(ent)
{
	let position = TriggerHelper.GetEntityPosition2D(ent);
	return position && position.y > TriggerHelper.GetMapSizeTiles() * 2;
};

Trigger.prototype.KingInTheNorth_SetNorthernStance = function(stance)
{
	for (let ent of TriggerHelper.GetPlayerEntitiesByClass(0, "Human"))
		if (this.KingInTheNorth_IsNorthernEntity(ent))
			TriggerHelper.SetUnitStance(ent, stance);
};

Trigger.prototype.KingInTheNorth_IsNorthernCityEntity = function(ent)
{
	let position = TriggerHelper.GetEntityPosition2D(ent);
	if (!position || !this.kingInTheNorth_northCityCenter)
		return false;

	let dx = position.x - this.kingInTheNorth_northCityCenter.x;
	let dy = position.y - this.kingInTheNorth_northCityCenter.y;
	return dx * dx + dy * dy <= 145 * 145;
};

Trigger.prototype.KingInTheNorth_RefreshNorthernSpawnPoints = function()
{
	const spawnClasses = globalThis.KingInTheNorthCityAPI.attackerBalancing.reduce((classes, entry) =>
		classes.concat(entry.buildingClasses), []);
	this.kingInTheNorth_northernSpawnPoints = TriggerHelper.GetPlayerEntitiesByClass(
		globalThis.KingInTheNorthCityAPI.playerID, spawnClasses).filter(ent =>
			this.KingInTheNorth_IsNorthernEntity(ent));
};

Trigger.prototype.KingInTheNorth_Init = function()
{
	this.kingInTheNorth_phaseTwoActive = false;
	this.kingInTheNorth_northernSpawnPoints = [];
	this.kingInTheNorth_northernFoundations = [];
	let northCityAnchors = this.GetTriggerPoints("C");
	this.kingInTheNorth_northCityCenter = northCityAnchors.length ?
		TriggerHelper.GetEntityPosition2D(northCityAnchors[0]) : undefined;
	this.KingInTheNorth_SetNorthernStance("passive");
	this.RegisterTrigger("OnStructureBuilt", "KingInTheNorth_NorthernStructureBuilt", { "enabled": true });
	this.RegisterTrigger("OnOwnershipChanged", "KingInTheNorth_NorthernOwnershipChanged", { "enabled": true });
};

Trigger.prototype.KingInTheNorth_CheckNorthernVictory = function(playerID)
{
	if (!this.kingInTheNorth_phaseTwoActive || this.kingInTheNorth_city_won)
		return;

	this.KingInTheNorth_RefreshNorthernSpawnPoints();
	if (this.kingInTheNorth_northernSpawnPoints.length)
		return;

	let activePlayers = Engine.QueryInterface(SYSTEM_ENTITY, IID_PlayerManager).GetActivePlayers();
	let winner = playerID > 0 ? playerID : activePlayers[0];
	if (!winner)
		return;

	Engine.QueryInterface(SYSTEM_ENTITY, IID_GuiInterface).PushNotification({
		"message": markForTranslation("The North has fallen! All northern strongholds have been defeated."),
		"translateMessage": true
	});
	TriggerHelper.SetPlayerWon(
		winner,
		n => markForPluralTranslation(
			"%(lastPlayer)s has won by defeating every northern stronghold.",
			"%(players)s and %(lastPlayer)s have won by defeating every northern stronghold.",
			n),
		n => markForPluralTranslation(
			"%(lastPlayer)s has been defeated.",
			"%(players)s and %(lastPlayer)s have been defeated.",
			n));
	this.kingInTheNorth_city_won = true;
};

Trigger.prototype.KingInTheNorth_NorthernOwnershipChanged = function(data)
{
	if (!this.kingInTheNorth_phaseTwoActive || data.from != globalThis.KingInTheNorthCityAPI.playerID)
		return;

	this.KingInTheNorth_CheckNorthernVictory(data.to);
};

Trigger.prototype.KingInTheNorth_NorthernStructureBuilt = function(data)
{
	let index = this.kingInTheNorth_northernFoundations.indexOf(data.foundation);
	if (index == -1)
		return;

	this.kingInTheNorth_northernFoundations.splice(index, 1);
	if (this.KingInTheNorth_IsNorthernEntity(data.building))
		this.kingInTheNorth_northernSpawnPoints.push(data.building);
};

Trigger.prototype.KingInTheNorth_SpawnNorthernAttack = function()
{
	if (!this.kingInTheNorth_phaseTwoActive)
		return;

	this.KingInTheNorth_RefreshNorthernSpawnPoints();
	let activePlayers = Engine.QueryInterface(SYSTEM_ENTITY, IID_PlayerManager).GetActivePlayers();
	let playerEntities = activePlayers.map(playerID =>
		TriggerHelper.GetEntitiesByPlayer(playerID).filter(TriggerHelper.IsInWorld));
	let patrolTargets = playerEntities.reduce((entities, player) => entities.concat(player), []);
	let spawnPoints = shuffleArray(this.kingInTheNorth_northernSpawnPoints).slice(0, 12);
	let time = TriggerHelper.GetMinutes();
	let totalSpawnCount = 0;

	for (let spawnEnt of spawnPoints)
	{
		let balancing = globalThis.KingInTheNorthCityAPI.attackerBalancing.find(entry =>
			TriggerHelper.MatchEntitiesByClass([spawnEnt], entry.buildingClasses).length);
		if (!balancing)
			continue;

		let unitCount = Math.min(9, Math.max(4,
			Math.round(3 + this.GetDifficulty() + Math.min(2, time / 45))));
		let composition = globalThis.KingInTheNorthCityAPI.sanitizeTemplateComposition(
			balancing.unitComposition(time, this.kingInTheNorth_city_heroes));
		if (!composition.length)
			continue;

		let templates = TriggerHelper.BalancedTemplateComposition(composition, unitCount);
		let units = this.KingInTheNorth_City_SpawnTemplates(spawnEnt, templates);
		totalSpawnCount += units.length;
		let onagers = units.filter(ent => this.KingInTheNorth_City_IsOnager(ent));
		let mobileUnits = units.filter(ent => !this.KingInTheNorth_City_IsOnager(ent));
		this.KingInTheNorth_City_SendEntitiesToRandomAttack(playerEntities, patrolTargets, mobileUnits, false);
		this.KingInTheNorth_City_SendOnagersToRandomAttack(playerEntities, onagers);
	}

	if (totalSpawnCount)
		Engine.QueryInterface(SYSTEM_ENTITY, IID_GuiInterface).PushNotification({
			"message": markForTranslation("The North attacks!"),
			"translateMessage": true
		});

	this.DoAfterDelay(4 * 60 * 1000, "KingInTheNorth_SpawnNorthernAttack", {});
};

Trigger.prototype.KingInTheNorth_ExpandNorthernCity = function()
{
	if (!this.kingInTheNorth_phaseTwoActive || !this.kingInTheNorth_northCityCenter)
		return;

	this.KingInTheNorth_RefreshNorthernSpawnPoints();
	let spawnEnt = pickRandom(this.kingInTheNorth_northernSpawnPoints);
	if (spawnEnt)
	{
		let builders = TriggerHelper.SpawnUnits(
			spawnEnt, pickRandom(globalThis.KingInTheNorthCityAPI.templates.citizenSoldier_infantry),
			8, globalThis.KingInTheNorthCityAPI.playerID);
		let templates = [
			"structures/iber/barracks", "structures/iber/barracks",
			"structures/iber/stable", "structures/iber/arsenal",
			"structures/iber/fortress", "structures/iber/temple"
		];
		let cmpPlayer = QueryPlayerIDInterface(globalThis.KingInTheNorthCityAPI.playerID);
		let foundation = false;
		for (let retry = 0; retry < 20 && !foundation; ++retry)
		{
			// Expand predominantly towards the south, away from the map edge.
			let angle = randFloat(0, Math.PI);
			let radius = randFloat(80, 140);
			let position = {
				"x": this.kingInTheNorth_northCityCenter.x + Math.cos(angle) * radius,
				"y": this.kingInTheNorth_northCityCenter.y - Math.sin(angle) * radius
			};
			// Never let phase-two construction cross the central divide into the
			// players' southern half, even on an unusually small map.
			if (position.y <= TriggerHelper.GetMapSizeTiles() * 2 + 40)
				continue;
			foundation = this.KingInTheNorth_City_rebuildCity_TryConstructBuilding(
				globalThis.KingInTheNorthCityAPI.playerID, cmpPlayer, cmpPlayer.CanControlAllUnits(), {
					"type": "construct",
					"template": pickRandom(templates),
					"x": position.x,
					"z": position.y,
					"angle": randFloat(0, 2 * Math.PI),
					"actorSeed": randIntExclusive(0, Math.pow(2, 16)),
					"entities": builders,
					"autorepair": true,
					"autocontinue": false,
					"queued": false,
					"pushFront": false,
					"formation": pickRandom(globalThis.KingInTheNorthCityAPI.formations)
				});
		}
		if (foundation)
			this.kingInTheNorth_northernFoundations.push(foundation);
	}

	// Keep phase-two expansion deliberately assertive.
	this.DoAfterDelay(75 * 1000, "KingInTheNorth_ExpandNorthernCity", {});
};

Trigger.prototype.KingInTheNorth_Activate = function(playerID)
{
	if (this.kingInTheNorth_phaseTwoActive)
		return;

	this.kingInTheNorth_phaseTwoActive = true;
	this.KingInTheNorth_SetNorthernStance("aggressive");
	this.KingInTheNorth_RefreshNorthernSpawnPoints();
	Engine.QueryInterface(SYSTEM_ENTITY, IID_GuiInterface).PushNotification({
		"message": "The King in the North awakens! The war for the North has begun.",
		"translateMessage": false
	});
	this.KingInTheNorth_CheckNorthernVictory(playerID);
	// Give players time to establish a defensible bridgehead in the newly
	// awakened north before its city begins launching armies.
	this.DoAfterDelay(7 * 60 * 1000, "KingInTheNorth_SpawnNorthernAttack", {});
	this.DoAfterDelay(10 * 1000, "KingInTheNorth_ExpandNorthernCity", {});
};

Engine.QueryInterface(SYSTEM_ENTITY, IID_Trigger).RegisterTrigger(
	"OnInitGame", "KingInTheNorth_Init", { "enabled": true });
