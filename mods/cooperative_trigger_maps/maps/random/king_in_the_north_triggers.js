// Separate modifier IDs keep both milestone bonuses additive and preserve them
// when the population cap manager redistributes team or world population.
Trigger.prototype.KingInTheNorth_GrantPopulationBonus = function(milestone, playerID = 0)
{
	let cmpModifiersManager = Engine.QueryInterface(SYSTEM_ENTITY, IID_ModifiersManager);
	let cmpPlayerManager = Engine.QueryInterface(SYSTEM_ENTITY, IID_PlayerManager);
	let modifierID = "king_in_the_north/population/" + milestone;
	for (let activePlayer of cmpPlayerManager.GetActivePlayers())
	{
		let playerEnt = cmpPlayerManager.GetPlayerByID(activePlayer);
		if (cmpModifiersManager.HasAnyModifier(modifierID, playerEnt))
			continue;

		cmpModifiersManager.AddModifiers(modifierID, {
			"Player/MaxPopulation": [{
				"affects": ["Player"],
				"add": activePlayer == playerID ? 75 : 50
			}]
		}, playerEnt);
	}
};

Trigger.prototype.KingInTheNorth_FirstWallBreached = function(playerID)
{
	if (this.kingInTheNorth_wallPopulationBonusGranted)
		return;

	this.kingInTheNorth_wallPopulationBonusGranted = true;
	this.KingInTheNorth_GrantPopulationBonus("first_wall", playerID);
};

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

Trigger.prototype.KingInTheNorth_RefreshNorthernSpawnPoints = function()
{
	this.kingInTheNorth_northernSpawnPoints = TriggerHelper.GetPlayerEntitiesByClass(
		globalThis.KingInTheNorthCityAPI.playerID, "Structure").filter(ent =>
	{
		let cmpIdentity = Engine.QueryInterface(ent, IID_Identity);
		return this.KingInTheNorth_IsNorthernEntity(ent) && cmpIdentity &&
			!MatchesClassList(cmpIdentity.GetClassesList(), "Wall");
	});
};

Trigger.prototype.KingInTheNorth_Init = function()
{
	this.kingInTheNorth_phaseTwoActive = false;
	this.kingInTheNorth_northernSpawnPoints = [];
	this.KingInTheNorth_SetNorthernStance("passive");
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

Trigger.prototype.KingInTheNorth_SpawnNorthernAttack = function()
{
	if (!this.kingInTheNorth_phaseTwoActive)
		return;

	this.KingInTheNorth_RefreshNorthernSpawnPoints();
	let activePlayers = Engine.QueryInterface(SYSTEM_ENTITY, IID_PlayerManager).GetActivePlayers();
	let playerEntities = activePlayers.map(playerID =>
		TriggerHelper.GetEntitiesByPlayer(playerID).filter(TriggerHelper.IsInWorld));
	let patrolTargets = playerEntities.reduce((entities, player) => entities.concat(player), []);
	// Every surviving northern structure contributes to the wave. Clearing the
	// occupied north therefore progressively shortens and weakens later attacks.
	let spawnPoints = shuffleArray(this.kingInTheNorth_northernSpawnPoints);
	let time = TriggerHelper.GetMinutes();
	let totalSpawnCount = 0;

	for (let spawnEnt of spawnPoints)
	{
		let balancing = globalThis.KingInTheNorthCityAPI.attackerBalancing.find(entry =>
			TriggerHelper.MatchEntitiesByClass([spawnEnt], entry.buildingClasses).length);
		// Houses and defensive towers are northern spawn points too. They use
		// the ordinary barracks composition when no specialized entry exists.
		if (!balancing)
			balancing = globalThis.KingInTheNorthCityAPI.attackerBalancing.find(entry =>
				entry.buildingClasses.includes("Barracks"));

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

	this.DoAfterDelay(5 * 60 * 1000, "KingInTheNorth_SpawnNorthernAttack", {});
};

Trigger.prototype.KingInTheNorth_Activate = function(playerID)
{
	if (this.kingInTheNorth_phaseTwoActive)
		return;

	this.kingInTheNorth_phaseTwoActive = true;
	this.KingInTheNorth_GrantPopulationBonus("northern_war");
	this.KingInTheNorth_SetNorthernStance("aggressive");
	this.KingInTheNorth_RefreshNorthernSpawnPoints();
	Engine.QueryInterface(SYSTEM_ENTITY, IID_GuiInterface).PushNotification({
		"message": "The King in the North awakens! The war for the North has begun.",
		"translateMessage": false
	});
	this.KingInTheNorth_CheckNorthernVictory(playerID);
	this.DoAfterDelay(30 * 1000, "KingInTheNorth_SpawnNorthernAttack", {});
};

Engine.QueryInterface(SYSTEM_ENTITY, IID_Trigger).RegisterTrigger(
	"OnInitGame", "KingInTheNorth_Init", { "enabled": true });

// Structured diagnostics use simulation time and never consume random numbers.
Trigger.prototype.KingInTheNorth_Log = function(event, details)
{
	print("KITN " + JSON.stringify(Object.assign({ "time": TriggerHelper.GetTime(), "event": event }, details)) + "\n");
};

Trigger.prototype.KingInTheNorth_LogTargetPool = function(label, playerEntities, classes)
{
	let players = Engine.QueryInterface(SYSTEM_ENTITY, IID_PlayerManager).GetActivePlayers();
	this.KingInTheNorth_Log("target_pool", {
		"label": label,
		"players": players.map((player, i) => ({
			"player": player,
			"eligible": TriggerHelper.MatchEntitiesByClass(playerEntities[i], classes).length,
			"sampled": Math.min(10, TriggerHelper.MatchEntitiesByClass(playerEntities[i], classes).length)
		}))
	});
};

Trigger.prototype.KingInTheNorth_LogAssignment = function(label, target, units)
{
	if (!units.length)
		return;
	let ownership = Engine.QueryInterface(target, IID_Ownership);
	let player = ownership ? ownership.GetOwner() : -1;
	if (!this.kingInTheNorth_attackAssignments)
		this.kingInTheNorth_attackAssignments = {};
	let key = label + ":" + player;
	this.kingInTheNorth_attackAssignments[key] = (this.kingInTheNorth_attackAssignments[key] || 0) + units.length;
	this.KingInTheNorth_Log("assignment", {
		"label": label, "player": player, "target": target,
		"units": units.length, "cumulativeUnits": this.kingInTheNorth_attackAssignments[key]
	});
};

Trigger.prototype.KingInTheNorth_RecordDamage = function(target, player, before, after, classes)
{
	let wall = this.kingInTheNorth_city_escalatingDefense_walls &&
		this.kingInTheNorth_city_escalatingDefense_walls.includes(target);
	if (before <= after)
		return;
	if (wall)
	{
		if (!this.kingInTheNorth_wallHits)
			this.kingInTheNorth_wallHits = {};
		this.kingInTheNorth_wallHits[target] = player;
		this.KingInTheNorth_Log("wall_hit", { "target": target, "player": player, "damage": before - after, "remaining": after });
	}
	if (after > 0)
		return;

	if (!this.kingInTheNorth_kills)
		this.kingInTheNorth_kills = {};
	if (Object.prototype.hasOwnProperty.call(this.kingInTheNorth_kills, target))
		return;
	this.kingInTheNorth_kills[target] = player;
	this.KingInTheNorth_Log("kill", { "target": target, "player": player, "classes": classes });

	// Mark the breach immediately, also for siege kills in the same simulation turn.
	if (wall)
		this.KingInTheNorth_FirstWallBreached(player);

	let players = Engine.QueryInterface(SYSTEM_ENTITY, IID_PlayerManager).GetActivePlayers();
	if (!players.includes(player))
		return;
	let recipients = classes.includes("StoneThrower") ? [player] :
		classes.includes("Ram") && this.kingInTheNorth_wallPopulationBonusGranted ? players.filter(id => id != player) : [];
	let manager = Engine.QueryInterface(SYSTEM_ENTITY, IID_ModifiersManager);
	let playerManager = Engine.QueryInterface(SYSTEM_ENTITY, IID_PlayerManager);
	for (let recipient of recipients)
		manager.AddModifiers("king_in_the_north/siege_kill/" + target, {
			"Player/MaxPopulation": [{ "affects": ["Player"], "add": 1 }]
		}, playerManager.GetPlayerByID(recipient));
	if (recipients.length)
		this.KingInTheNorth_Log("siege_bonus", { "target": target, "killer": player, "recipients": recipients, "bonus": 1 });
};

// Map-local observation of the existing damage path. Health destruction is
// deferred by the engine, so hitpoints remain readable after a lethal hit.
// Installing at script load also reinstalls the observer when loading a save.
if (!AttackHelper.kingInTheNorthDamageObserver)
{
	AttackHelper.kingInTheNorthDamageObserver = true;
	let handleAttackEffects = AttackHelper.HandleAttackEffects;
	AttackHelper.HandleAttackEffects = function(target, data, bonusMultiplier = 1)
	{
		let trigger = Engine.QueryInterface(SYSTEM_ENTITY, IID_Trigger);
		let ownership = Engine.QueryInterface(target, IID_Ownership);
		let health = Engine.QueryInterface(target, IID_Health);
		let identity = Engine.QueryInterface(target, IID_Identity);
		let classes = identity ? identity.GetClassesList() : [];
		let observed = ownership && ownership.GetOwner() == 0 && health &&
			(classes.includes("Wall") || classes.includes("StoneThrower") || classes.includes("Ram"));
		let before = observed ? health.GetHitpoints() : 0;
		let attackerOwnership = Engine.QueryInterface(data.attacker, IID_Ownership);
		let player = attackerOwnership && attackerOwnership.GetOwner() != INVALID_PLAYER ?
			attackerOwnership.GetOwner() : data.attackerOwner;
		let result = handleAttackEffects.call(this, target, data, bonusMultiplier);
		if (observed && before > 0)
			trigger.KingInTheNorth_RecordDamage(target, player, before, health.GetHitpoints(), classes);
		return result;
	};
}

Trigger.prototype.KingInTheNorth_LogPool = function(label, targets)
{
	let counts = {};
	for (let player of Engine.QueryInterface(SYSTEM_ENTITY, IID_PlayerManager).GetActivePlayers())
		counts[player] = 0;
	for (let target of targets)
	{
		let owner = Engine.QueryInterface(target, IID_Ownership).GetOwner();
		counts[owner] = (counts[owner] || 0) + 1;
	}
	this.KingInTheNorth_Log("sampled_targets", { "label": label, "counts": counts });
};
