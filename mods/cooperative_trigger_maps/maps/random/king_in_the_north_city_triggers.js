
/**
 * The city is patroled along its paths by infantry champions that respawn reoccuringly.
 * There are increasingly great gaia attacks started from the different buildings.
 * The players can destroy gaia buildings to reduce the number of attackers for the future.
 */

/**
 * If set to true, it will print how many templates would be spawned if the players were not defeated.
 */
const dryRun = false;

/**
 * If enabled, prints the number of units to the command line output.
 */
const showDebugLog = true;

/**
 * Since Gaia doesn't have a TechnologyManager, Advanced and Elite soldiers have the same statistics as Basic.
 */
var kingInTheNorth_city_rank = "Basic";

/**
 * Limit the total amount of gaia units spawned for performance reasons.
 */
var kingInTheNorth_city_maxPopulation = 1200;

/**
 * These are the templates spawned at the gamestart and during the game.
 */
var kingInTheNorth_city_civ = globalThis.kingInTheNorth_city_civ || "gaul";
var kingInTheNorth_city_enableCityExpansion = globalThis.kingInTheNorth_city_enableCityExpansion !== false;
var kingInTheNorth_city_cityExpansionStartMinute = globalThis.kingInTheNorth_city_cityExpansionStartMinute || 40;
var kingInTheNorth_city_wonderCaptureMode = globalThis.kingInTheNorth_city_wonderCaptureMode || "victory";
var kingInTheNorth_city_centralSpawnRadius = globalThis.kingInTheNorth_city_centralSpawnRadius || Infinity;
var kingInTheNorth_city_repeatWallBreachCounterattacks = globalThis.kingInTheNorth_city_repeatWallBreachCounterattacks !== false;

// Iberians have no stone-thrower. Gaia can own and command foreign templates.
var kingInTheNorth_city_catapultTemplates = ["units/rome/siege_onager_unpacked"];

var kingInTheNorth_city_templateClasses = deepfreeze({
    "heroes": "Hero",
    "champions": "Champion",
    "siege_ram": "Siege+Ram",
    "champion_infantry": "Champion+Infantry",
    "champion_infantry_melee": "Champion+Infantry+Melee",
    "champion_infantry_ranged": "Champion+Infantry+Ranged",
    "champion_cavalry": "Champion+Cavalry",
    "champion_cavalry_melee": "Champion+Cavalry+Melee",
    "citizenSoldiers": "CitizenSoldier",
    "citizenSoldier_infantry": "CitizenSoldier+Infantry",
    "citizenSoldier_infantry_melee": "CitizenSoldier+Infantry+Melee",
    "citizenSoldier_infantry_ranged": "CitizenSoldier+Infantry+Ranged",
    "citizenSoldier_cavalry": "CitizenSoldier+Cavalry",
    "citizenSoldier_cavalry_melee": "CitizenSoldier+Cavalry+Melee",
    "healers": "Healer",
    "females": "FemaleCitizen"
});

var kingInTheNorth_city_templateFallbacks = deepfreeze({
    "siege_ram": "champion_cavalry",
    "healers": "champion_infantry_ranged"
});

var kingInTheNorth_city_templates = deepfreeze(Object.keys(kingInTheNorth_city_templateClasses).reduce((templates, name) => {
    let templateNames = TriggerHelper.GetTemplateNamesByClasses(
        kingInTheNorth_city_templateClasses[name],
        kingInTheNorth_city_civ,
        undefined,
        kingInTheNorth_city_rank,
        true);

    if (!templateNames.length && kingInTheNorth_city_templateFallbacks[name])
        templateNames = templates[kingInTheNorth_city_templateFallbacks[name]];

    templates[name] = templateNames;
    return templates;
}, {}));

var sanitizeTemplateComposition = templateComposition =>
    templateComposition.filter(templateBalance =>
        templateBalance &&
        Array.isArray(templateBalance.templates) &&
        templateBalance.templates.length &&
        (
            templateBalance.frequency > 0 ||
            templateBalance.count > 0 ||
            templateBalance.unique_entities
        ));

/**
 * These are the formations patroling and attacking units can use.
*/
var kingInTheNorth_city_formations = [
    "special/formations/line_closed",
    "special/formations/box"
];

/**
 *  Balancing helper function.
 *
 *  @returns min0 value at the beginning of the game, min60 after 60 minutes of gametime or longer and
 *  a proportionate number between these two values before the first 60 minutes are reached.
 */
var scaleByTime = (minCurrent, min0, min60) => min0 + (min60 - min0) * Math.min(1, minCurrent / 60);

/**
 *  @returns min value at map size 128 (very small), max at map size 512 and
 *  a proportionate number between these two values.
 */
var scaleByMapSize = (min, max) => min + (max - min) * (TriggerHelper.GetMapSizeTiles() - 128) / (512 - 128);

/**
 * Defensive Infantry units patrol along the paths of the city.
 */
var kingInTheNorth_city_cityPatrolGroup_count = time => TriggerHelper.GetMapSizeTiles() > 192 ? scaleByTime(time, 3, scaleByMapSize(3, 10)) : 0;
var kingInTheNorth_city_cityPatrolGroup_interval = time => scaleByTime(time, 5, 3);
var kingInTheNorth_city_cityPatrolGroup_balancing = {
    "buildingClasses": ["Wonder", "Temple", "CivCentre", "Fortress", "Barracks", "Embassy"],
    "unitCount": time => Math.min(20, scaleByTime(time, 10, 45)),
    "unitComposition": (time, heroes) => [
        {
            "templates": kingInTheNorth_city_templates.champion_infantry_melee,
            "frequency": scaleByTime(time, 0, 2)
        },
        {
            "templates": kingInTheNorth_city_templates.champion_infantry_ranged,
            "frequency": scaleByTime(time, 0, 3)
        },
        {
            "templates": kingInTheNorth_city_templates.citizenSoldier_infantry_melee,
            "frequency": scaleByTime(time, 2, 0)
        },
        {
            "templates": kingInTheNorth_city_templates.citizenSoldier_infantry_ranged,
            "frequency": scaleByTime(time, 3, 0)
        }
    ],
    "targetClasses": () => "Unit+!Ship"
};

/**
 * Frequently the buildings spawn different units that attack the players groupwise.
 * Leave more time between the attacks in later stages of the game since the attackers become much stronger over time.
 */
var kingInTheNorth_city_attackInterval = (time, difficulty) => randFloat(5, 6) + time / difficulty / 15;            /* Changed here for quicker attacks */

/**
 * Prevent city patrols chasing the starting units in nomad mode.
 */
var kingInTheNorth_city_firstCityPatrolTime = (difficulty, isNomad) =>
    (isNomad ? 7 - difficulty : 0);

/**
 * Delay the first attack in nomad mode.
 */
var kingInTheNorth_city_firstAttackTime = (difficulty, isNomad) => 
    kingInTheNorth_city_attackInterval(0, difficulty) +
    2 * Math.max(0, 3 - difficulty) + 2 + 
    (isNomad ?  9 - difficulty : 0);

/**
 * Frequently the buildings spawn different units that expand the city
 */
var kingInTheNorth_city_cityExpansionInterval = difficulty =>
    randFloat(2, 3) + 8 - 1.5 * difficulty;

var kingInTheNorth_city_rebuildCityAfterDestruction = false;

/**
 * Delay the city expansion depending on difficulty
 */
var kingInTheNorth_city_firstCityExpansionTime = () =>
    Math.max(0, kingInTheNorth_city_cityExpansionStartMinute - TriggerHelper.GetMinutes());

/**
 * Account for varying mapsizes and number of players when spawning attackers.
 */
var kingInTheNorth_city_attackerGroup_sizeFactor = (numPlayers, numInitialSpawnPoints, difficulty) =>
    numPlayers / numInitialSpawnPoints * (difficulty + 2) * 0.85;               /* Change here for bigger attack groups */

/**
 * Assume gaia to be the native city player.
 */
var kingInTheNorth_city_playerID = 0;

/**
 * City patrols soldiers will patrol along these triggerpoints on the crossings of the city paths.
 */
var kingInTheNorth_city_cityPatrolGroup_triggerPointPath = "A";

/**
 * Attackers will patrol these points after having finished the attack-walk order.
 */
var kingInTheNorth_city_attackerGroup_triggerPointPatrol = "B";

/**
 * Number of points the attackers patrol.
 */
var kingInTheNorth_city_patrolPointCount = 6;

/**
 * This defines which units are spawned and garrisoned at the gamestart per building.
 */
var kingInTheNorth_city_buildingGarrison = difficulty => [
    {
        "buildingClasses": ["Wonder", "Temple", "CivCentre", "Fortress"],
        "unitTemplates": kingInTheNorth_city_templates.champions,
        "capacityRatio": 1
    },
    {
        "buildingClasses": ["Barracks"],
        "unitTemplates": [...kingInTheNorth_city_templates.citizenSoldier_infantry, ...kingInTheNorth_city_templates.champion_infantry],
        "capacityRatio": 1
    },
    {
        "buildingClasses": ["Tower"],
        "unitTemplates": kingInTheNorth_city_templates.champion_infantry,
        "capacityRatio": 1
    },
    {
        "buildingClasses": ["Arsenal"],
        "unitTemplates": kingInTheNorth_city_templates.siege_ram,
        "capacityRatio": 1
    },
    {
        "buildingClasses": ["Stable"],
        "unitTemplates": [...kingInTheNorth_city_templates.citizenSoldier_cavalry, ...kingInTheNorth_city_templates.champion_cavalry],
        "capacityRatio": 1
    },
    {
        "buildingClasses": ["House"],
        "unitTemplates": [...kingInTheNorth_city_templates.females, ...kingInTheNorth_city_templates.healers],
        "capacityRatio": 0.5
    },
    {
        "buildingClasses": ["WallTower"],
        "unitTemplates": [...kingInTheNorth_city_templates.citizenSoldier_infantry, ...kingInTheNorth_city_templates.champion_infantry],
        "capacityRatio": 1
    },
    {
        "buildingClasses": ["WallLong", "WallMedium", "WallShort"],
        "unitTemplates": kingInTheNorth_city_templates.citizenSoldier_infantry_ranged,
        "capacityRatio": 1
    }
];

/**
 * This defines which units are spawned at the different buildings at the given time.
 * The buildings are ordered by strength.
 * Notice that there are always 2 groups of these count spawned, one for each side!
 * The units should do a walk-attack to random player CCs
 */
var kingInTheNorth_city_attackerGroup_balancing = [
    {
        // This should be the most influential building
        "buildingClasses": ["Wonder"],
        "unitCount": time => scaleByTime(time, -30, 85),
        "unitComposition": (time, heroes) => [
            {
                "templates": kingInTheNorth_city_templates.heroes,
                "count": randBool(scaleByTime(time, -0.5, 2)) ? 1 : 0,
                "unique_entities": heroes
            },
            {
                "templates": kingInTheNorth_city_templates.healers,
                "frequency": randFloat(0, 0.1)
            },
            {
                "templates": kingInTheNorth_city_templates.champions,
                "frequency": scaleByTime(time, 0, 0.6)
            },
            {
                "templates": kingInTheNorth_city_templates.champion_infantry_ranged,
                "frequency": scaleByTime(time, 0, 0.4)
            },
            {
                "templates": kingInTheNorth_city_templates.citizenSoldiers,
                "frequency": scaleByTime(time, 1, 0)
            },
            {
                "templates": kingInTheNorth_city_templates.citizenSoldier_infantry_ranged,
                "frequency": scaleByTime(time, 1, 0)
            }
        ],
        "formations": kingInTheNorth_city_formations,
        "targetClasses": () => "Unit+!Ship"
    },
    {
        "buildingClasses": ["Fortress"],
        "unitCount": time => scaleByTime(time, 0, 45),
        "unitComposition": (time, heroes) => [
            {
                "templates": kingInTheNorth_city_templates.heroes,
                "count": randBool(scaleByTime(time, -0.5, 1.5)) ? 1 : 0,
                "unique_entities": heroes
            },
            {
                "templates": kingInTheNorth_city_templates.champions,
                "frequency": scaleByTime(time, 0, 1)
            },
            {
                "templates": kingInTheNorth_city_templates.citizenSoldiers,
                "frequency": scaleByTime(time, 1, 0)
            }
        ],
        "formations": kingInTheNorth_city_formations,
        "targetClasses": () => "Unit+!Ship"
    },
    {
        // These should only train the strongest units
        "buildingClasses": ["Temple"],
        "unitCount": time => Math.min(45, scaleByTime(time, -30, 90)),
        "unitComposition": (time, heroes) => [
            {
                "templates": kingInTheNorth_city_templates.heroes,
                "count": randBool(scaleByTime(time, -0.5, 1)) ? 1 : 0,
                "unique_entities": heroes
            },
            {
                "templates": kingInTheNorth_city_templates.champion_infantry_melee,
                "frequency": 0.5
            },
            {
                "templates": kingInTheNorth_city_templates.champion_infantry_ranged,
                "frequency": 0.5
            },
            {
                "templates": kingInTheNorth_city_templates.healers,
                "frequency": randFloat(0.05, 0.2)
            }
        ],
        "formations": kingInTheNorth_city_formations,
        "targetClasses": () => "Unit+!Ship"
    },
    {
        "buildingClasses": ["CivCentre"],
        "unitCount": time => Math.min(40, scaleByTime(time, 0, 80)),
        "unitComposition": (time, heroes) => [
            {
                "templates": kingInTheNorth_city_templates.heroes,
                "count": randBool(scaleByTime(time, -0.5, 0.5)) ? 1 : 0,
                "unique_entities": heroes
            },
            {
                "templates": kingInTheNorth_city_templates.champion_infantry,
                "frequency": scaleByTime(time, 0, 1)
            },
            {
                "templates": kingInTheNorth_city_templates.citizenSoldiers,
                "frequency": scaleByTime(time, 1, 0)
            }
        ],
        "formations": kingInTheNorth_city_formations,
        "targetClasses": () => "Unit+!Ship"
    },
    {
        "buildingClasses": ["Stable"],
        "unitCount": time => Math.min(30, scaleByTime(time, -10, 60)),
        "unitComposition": (time, heroes) => [
            {
                "templates": kingInTheNorth_city_templates.citizenSoldier_cavalry_melee,
                "frequency": scaleByTime(time, 2, 0)
            },
            {
                "templates": kingInTheNorth_city_templates.champion_cavalry_melee,
                "frequency": scaleByTime(time, 0, 1)
            }
        ],
        "formations": kingInTheNorth_city_formations,
        "targetClasses": () => "Unit+!Ship"
    },
    {
        "buildingClasses": ["Barracks"],
        "unitCount": time => Math.min(35, scaleByTime(time, 0, 70)),
        "unitComposition": (time, heroes) => [
            {
                "templates": kingInTheNorth_city_templates.citizenSoldier_infantry,
                "frequency": 1
            }
        ],
        "formations": kingInTheNorth_city_formations,
        "targetClasses": () => "Unit+!Ship"
    },
    {
        "buildingClasses": ["Arsenal"],
        "unitCount": time => scaleByTime(time, 1, 14),
        "unitComposition": (time, heroes) => [
            {
                "templates": kingInTheNorth_city_templates.siege_ram,
                "frequency": 0.75
            },
            {
                "templates": kingInTheNorth_city_catapultTemplates,
                "frequency": 0.25
            }
        ],
        "formations": [],
        "targetClasses": () => pickRandom(["Defensive SiegeEngine Monument Wonder", "Structure", "Structure", "Structure"])
    }
];

Trigger.prototype.debugLog = function(txt)
{
    if (showDebugLog)
    {
        let realtime = JSON.stringify(new Date()).split('T')[1].replace('\"', '').replace('Z', '');
        let ingametime = Math.round(TriggerHelper.GetTime());
        print("DEBUG [" + realtime + "] [" + ingametime + "] " + txt + "\n");
    }
};

// Function to create random position inside the map
Trigger.prototype.KingInTheNorth_City_rebuildCity_getRandomPosition = function()
{
    let mapradius = TriggerHelper.GetMapSizeTiles() * 2;
    let alpha = randFloat(0, 2 * Math.PI);              // TODO: restrict to desert?
    let radius = randFloat(0, mapradius);               // TODO: avoid inside the city?
    let x = Math.floor(Math.cos(alpha) * radius + mapradius);
    let y = Math.floor(Math.sin(alpha) * radius + mapradius);

    return { "x": x, "y": y };
}

// Modified version of TryConstructBuilding()
Trigger.prototype.KingInTheNorth_City_rebuildCity_TryConstructBuilding = function(player, cmpPlayer, controlAllUnits, cmd)
{
    var foundationTemplate = "foundation|" + cmd.template;

    // Tentatively create the foundation (we might find later that it's a invalid build command)
    var ent = Engine.AddEntity(foundationTemplate);
    if (ent == INVALID_ENTITY)
    {
        // Error (e.g. invalid template names)
        error("Error creating foundation entity for '" + cmd.template + "'");
        return false;
    }

    // Move the foundation to the right place
    var cmpPosition = Engine.QueryInterface(ent, IID_Position);
    cmpPosition.JumpTo(cmd.x, cmd.z);
    cmpPosition.SetYRotation(cmd.angle);

    // Make it owned by the current player
    var cmpOwnership = Engine.QueryInterface(ent, IID_Ownership);
    cmpOwnership.SetOwner(player);

    // Check whether building placement is valid
    var cmpBuildRestrictions = Engine.QueryInterface(ent, IID_BuildRestrictions);
    if (cmpBuildRestrictions)
    {
        var ret = cmpBuildRestrictions.CheckPlacement();
        if (!ret.success)
        {
            //warn("Invalid command: build restrictions check failed with '"+ret.message+"' for player "+player+": "+uneval(cmd));

            var cmpGuiInterface = Engine.QueryInterface(SYSTEM_ENTITY, IID_GuiInterface);
            ret.players = [player];
            cmpGuiInterface.PushNotification(ret);

            // Remove the foundation because the construction was aborted
            // move it out of world because it's not destroyed immediately.
            cmpPosition.MoveOutOfWorld();
            Engine.DestroyEntity(ent);
            return false;
        }
    }
    else
        error("cmpBuildRestrictions not defined");

    // Check entity limits
    var cmpEntityLimits = QueryPlayerIDInterface(player, IID_EntityLimits);
    if (cmpEntityLimits && !cmpEntityLimits.AllowedToBuild(cmpBuildRestrictions.GetCategory()))
    {
        //warn("Invalid command: build limits check failed for player "+player+": "+uneval(cmd));

        // Remove the foundation because the construction was aborted
        cmpPosition.MoveOutOfWorld();
        Engine.DestroyEntity(ent);
        return false;
    }

    var cmpVisual = Engine.QueryInterface(ent, IID_Visual);
    if (cmpVisual && cmd.actorSeed !== undefined)
        cmpVisual.SetActorSeed(cmd.actorSeed);

    // Initialise the foundation
    var cmpFoundation = Engine.QueryInterface(ent, IID_Foundation);
    cmpFoundation.InitialiseConstruction(cmd.template);

    // Tell the units to start building this new entity
    if (cmd.autorepair)
    {
        ProcessCommand(player, {
            "type": "repair",
            "entities": cmd.entities,
            "target": ent,
            "autocontinue": cmd.autocontinue,
            "queued": cmd.queued,
            "pushFront": cmd.pushFront,
            "formation": cmd.formation || undefined
        });
    }

    return ent;
}

Trigger.prototype.KingInTheNorth_City_rebuildCity_PlaceAndConstruct = function(template, retryCount)
{
    /* Step 1: Spawn group of units */
    let spawnEnt = pickRandom(this.kingInTheNorth_city_patrolGroupSpawnPoints);
    let templateCounts = TriggerHelper.BalancedTemplateComposition(
        sanitizeTemplateComposition(
        [{
            "templates": kingInTheNorth_city_templates.citizenSoldier_infantry,
            "frequency": 1
        }],
        ),
        5);
    let groupEntities = this.KingInTheNorth_City_SpawnTemplates(spawnEnt, templateCounts);
    this.KingInTheNorth_City_PrepareEntitiesForRandomAttack(groupEntities);

    /* Step 2: Try to place a foundation somewhere */
    let ent = false;
    for (let i = 0; i < retryCount && !ent; i ++) {
        let pos = this.KingInTheNorth_City_rebuildCity_getRandomPosition();
        
        let cmd = {
            "type": "construct",
            "template": template,
            "x": pos.x,
            "z": pos.y,
            "angle": 3 * Math.PI / 4,
            "actorSeed": randIntExclusive(0, Math.pow(2, 16)),
            "entities": groupEntities,
            "autorepair": true,
            "autocontinue": false,
            "queued": true,
            "pushFront": false,
            "formation": pickRandom(kingInTheNorth_city_formations)
        };
        
        let cmpPlayer = QueryPlayerIDInterface(kingInTheNorth_city_playerID);

        ent = this.KingInTheNorth_City_rebuildCity_TryConstructBuilding(
            kingInTheNorth_city_playerID,
            cmpPlayer,
            cmpPlayer.CanControlAllUnits(),
            cmd
        );
    }
    
    /* Step 3: If building could be placed, store foundation id for KingInTheNorth_City_StructureBuilt() */
    if (ent)
        this.KingInTheNorth_City_rebuildCity_unfinishedBuildings.push(ent);
        
    /* Step 4: Queue command for random attack, if building finished */
    let activePlayers = Engine.QueryInterface(SYSTEM_ENTITY, IID_PlayerManager).GetActivePlayers();
    let playerEntities = activePlayers.map(playerID =>
        TriggerHelper.GetEntitiesByPlayer(playerID).filter(TriggerHelper.IsInWorld));
    let patrolPoints = this.GetTriggerPoints(kingInTheNorth_city_attackerGroup_triggerPointPatrol);
    this.KingInTheNorth_City_SendEntitiesToRandomAttack(playerEntities, patrolPoints, groupEntities, true);
}

Trigger.prototype.KingInTheNorth_City_Init = function()
{
    let isNomad = !TriggerHelper.GetAllPlayersEntitiesByClass("CivCentre").length;

    this.KingInTheNorth_City_Init_TrackUnits();
    this.kingInTheNorth_city_cityExpansionEnabled = kingInTheNorth_city_enableCityExpansion;
    this.RegisterTrigger("OnPlayerCommand", "KingInTheNorth_City_TrackWallAttackCommand", { "enabled": true });
    this.RegisterTrigger("OnOwnershipChanged", "KingInTheNorth_City_OwnershipChange", { "enabled": true });
    this.RegisterTrigger("OnStructureBuilt", "KingInTheNorth_City_StructureBuilt", { "enabled": true });

    this.KingInTheNorth_City_SetDefenderStance();
    this.KingInTheNorth_City_StartRitualAnimations();
    this.KingInTheNorth_City_GarrisonBuildings();
    this.KingInTheNorth_City_StartAttackTimer(kingInTheNorth_city_firstAttackTime(this.GetDifficulty(), isNomad));
    this.DoAfterDelay(kingInTheNorth_city_firstCityPatrolTime(this.GetDifficulty(), isNomad) * 60 * 1000, "KingInTheNorth_City_SpawnCityPatrolGroups", {});
    if (this.kingInTheNorth_city_cityExpansionEnabled)
        this.KingInTheNorth_City_StartCityExpansionTimer(kingInTheNorth_city_firstCityExpansionTime(this.GetDifficulty()));
    
    this.KingInTheNorth_City_rebuildCity_unfinishedBuildings = [];
};

Trigger.prototype.KingInTheNorth_City_StructureBuilt = function(data)
{
    let index = this.KingInTheNorth_City_rebuildCity_unfinishedBuildings.indexOf(data.foundation);
    if (index > -1)
    {
        this.KingInTheNorth_City_rebuildCity_unfinishedBuildings.splice(index, 1);  // Remove foundation id from intermediate buffer
        if (this.KingInTheNorth_City_IsCentralSpawnPoint(data.building))
        {
            this.kingInTheNorth_city_attackerGroupSpawnPoints.push(data.building);      // Add new building to spawn points
            this.kingInTheNorth_city_patrolGroupSpawnPoints.push(data.building);
        }
        
        // Garrison troops in newly finished building
        let entityClasses = Engine.QueryInterface(data.building, IID_Identity).GetClassesList();
        for (let buildingGarrison of kingInTheNorth_city_buildingGarrison(this.GetDifficulty()))
        {
            if (buildingGarrison.buildingClasses.filter(value => entityClasses.includes(value)).length > 0)
            {
                this.kingInTheNorth_city_SpawnAndGarrisonAtEntity(kingInTheNorth_city_playerID, data.building, buildingGarrison.unitTemplates, buildingGarrison.capacityRatio)
                break;
            }
        }
    }
}

Trigger.prototype.KingInTheNorth_City_Init_TrackUnits = function()
{
    // Each item is an entity ID
    this.kingInTheNorth_city_heroes = [];

    // Each item is an array of entity IDs
    this.kingInTheNorth_city_patrolingUnits = [];

    // Keep track of population limit for attackers
    this.kingInTheNorth_city_attackerUnits = [];
    this.kingInTheNorth_city_attackTimerID = 0;

    // Array of entityIDs where patrol groups can spawn
    this.kingInTheNorth_city_patrolGroupSpawnPoints = TriggerHelper.GetPlayerEntitiesByClass(
        kingInTheNorth_city_playerID,
        kingInTheNorth_city_cityPatrolGroup_balancing.buildingClasses).filter(ent =>
            this.KingInTheNorth_City_IsCentralSpawnPoint(ent));

    this.debugLog("Patrol spawn points: " + uneval(this.kingInTheNorth_city_patrolGroupSpawnPoints));

    // Array of entityIDs where attacker groups can spawn
    this.kingInTheNorth_city_attackerGroupSpawnPoints = TriggerHelper.GetPlayerEntitiesByClass(
        kingInTheNorth_city_playerID,
        kingInTheNorth_city_attackerGroup_balancing.reduce((classes, attackerSpawning) => classes.concat(attackerSpawning.buildingClasses), [])).filter(ent =>
            this.KingInTheNorth_City_IsCentralSpawnPoint(ent));

    this.numInitialSpawnPoints = this.kingInTheNorth_city_attackerGroupSpawnPoints.length;

    this.debugLog("Attacker spawn points: " + uneval(this.kingInTheNorth_city_attackerGroupSpawnPoints));
        
    // Save number of walls to detect if 2 are broken
    this.kingInTheNorth_city_escalatingDefense_walls = TriggerHelper.GetPlayerEntitiesByClass(
        kingInTheNorth_city_playerID,
        "Wall").filter(ent => this.KingInTheNorth_City_IsCentralSpawnPoint(ent));
    this.kingInTheNorth_city_escalatingDefense_started = false;
    this.kingInTheNorth_city_escalatingDefense_notificationsShown = false;
    this.kingInTheNorth_city_escalatingDefense_lastNumDestroyedWalls = 0;
    this.kingInTheNorth_city_escalatingDefense_ramsSpawned = false;
    this.kingInTheNorth_city_escalatingDefense_counterattackStarted = false;
    this.kingInTheNorth_city_escalatingDefense_wallsCollapsed = false;
    this.kingInTheNorth_city_wallBreachWaveCount = 0;
    this.kingInTheNorth_city_wallAttackers = {};

    this.kingInTheNorth_city_escalationPlayer = 0;
    this.kingInTheNorth_city_punitiveWavePending = false;
    
    // Save that game is not yet won
    this.kingInTheNorth_city_won = false;
};

Trigger.prototype.KingInTheNorth_City_IsCentralSpawnPoint = function(ent)
{
    if (kingInTheNorth_city_centralSpawnRadius == Infinity)
        return true;

    let position = TriggerHelper.GetEntityPosition2D(ent);
    if (!position)
        return false;

    // Simulation positions use four world units per random-map tile.
    let center = TriggerHelper.GetMapSizeTiles() * 2;
    let dx = position.x - center;
    let dy = position.y - center;
    let radius = kingInTheNorth_city_centralSpawnRadius * TriggerHelper.GetMapSizeTiles() * 4;
    return dx * dx + dy * dy <= radius * radius;
};

// Exact-target commands are a fallback; actual damage and kills take precedence.
Trigger.prototype.KingInTheNorth_City_TrackWallAttackCommand = function(data)
{
    if (data.player <= 0 || !data.cmd)
        return;

    // Keep the last explicit order for this wall separately from actual hits.
    if (data.cmd.type == "attack" &&
        this.kingInTheNorth_city_escalatingDefense_walls.includes(data.cmd.target))
    {
        this.kingInTheNorth_city_wallAttackers[data.cmd.target] = data.player;
        this.KingInTheNorth_Log("wall_command", { "target": data.cmd.target, "player": data.player });
    }
};

Trigger.prototype.KingInTheNorth_City_SetDefenderStance = function()
{
    for (let ent of TriggerHelper.GetPlayerEntitiesByClass(kingInTheNorth_city_playerID, "Human"))
        TriggerHelper.SetUnitStance(ent, "aggressive");
};

Trigger.prototype.KingInTheNorth_City_StartRitualAnimations = function()
{
    this.DoRepeatedly(5 * 1000, "KingInTheNorth_City_UpdateRitualAnimations", {});
};

Trigger.prototype.KingInTheNorth_City_UpdateRitualAnimations = function()
{  
    // FIXME: Abused to periodically restart attack-walk of idle attacking units
    this.KingInTheNorth_City_RestartAttackWalk();
};

Trigger.prototype.KingInTheNorth_City_IsOnager = function(ent)
{
    let cmpIdentity = Engine.QueryInterface(ent, IID_Identity);
    return cmpIdentity && MatchesClassList(cmpIdentity.GetClassesList(), "Siege+!Ram");
};

Trigger.prototype.KingInTheNorth_City_RestartAttackWalk = function()
{
    let activePlayers = Engine.QueryInterface(SYSTEM_ENTITY, IID_PlayerManager).GetActivePlayers();
    let playerEntities = activePlayers.map(playerID =>
        TriggerHelper.GetEntitiesByPlayer(playerID).filter(TriggerHelper.IsInWorld));
    let patrolPoints = this.GetTriggerPoints(kingInTheNorth_city_attackerGroup_triggerPointPatrol);
    
    let groupEntities = [];
    let onagerEntities = [];
    for (let ent of this.kingInTheNorth_city_attackerUnits)
    {
        let cmpUnitAI = Engine.QueryInterface(ent, IID_UnitAI);
        if (!cmpUnitAI || !cmpUnitAI.GetCurrentState().endsWith(".IDLE"))
            continue;
        
        (this.KingInTheNorth_City_IsOnager(ent) ? onagerEntities : groupEntities).push(ent);
        this.debugLog("Idle = " + ent + uneval(cmpUnitAI))
    }
    
    this.KingInTheNorth_City_SendEntitiesToRandomAttack(playerEntities, patrolPoints, groupEntities, false);
    this.KingInTheNorth_City_SendOnagersToRandomAttack(playerEntities, onagerEntities);
}

Trigger.prototype.kingInTheNorth_city_SpawnAndGarrisonAtEntity = function(playerID, entGarrTurrHolder, templates, capacityPercent)
{
    let cmpGarrisonHolder = Engine.QueryInterface(entGarrTurrHolder, IID_GarrisonHolder);
    let cmpTurretHolder = Engine.QueryInterface(entGarrTurrHolder, IID_TurretHolder);
    if (!cmpGarrisonHolder && !cmpTurretHolder)
        return;

    let cmpSpace = cmpGarrisonHolder ? cmpGarrisonHolder.GetCapacity() : cmpTurretHolder.GetTurretPoints().length;
    let numUnits = Math.floor(cmpSpace * capacityPercent);
    let templateCompositions = TriggerHelper.RandomTemplateComposition(templates, numUnits);

    if (cmpGarrisonHolder)
        for (let template in templateCompositions)
            TriggerHelper.SpawnGarrisonedUnits(entGarrTurrHolder, template, templateCompositions[template], playerID);
    else
        for (let template in templateCompositions)
            TriggerHelper.SpawnTurretedUnits(entGarrTurrHolder, template, templateCompositions[template], playerID);
};

Trigger.prototype.kingInTheNorth_city_SpawnAndGarrisonAtClasses = function(playerID, classes, templates, capacityPercent)
{
    for (let entGarrTurrHolder of Engine.QueryInterface(SYSTEM_ENTITY, IID_RangeManager).GetEntitiesByPlayer(playerID))
    {
        let cmpIdentity = Engine.QueryInterface(entGarrTurrHolder, IID_Identity);
        if (!cmpIdentity || !MatchesClassList(cmpIdentity.GetClassesList(), classes))
            continue;
        
        this.kingInTheNorth_city_SpawnAndGarrisonAtEntity(playerID, entGarrTurrHolder, templates, capacityPercent);
    }
};

Trigger.prototype.KingInTheNorth_City_GarrisonBuildings = function()
{
    for (let buildingGarrison of kingInTheNorth_city_buildingGarrison(this.GetDifficulty()))
        this.kingInTheNorth_city_SpawnAndGarrisonAtClasses(kingInTheNorth_city_playerID, buildingGarrison.buildingClasses, buildingGarrison.unitTemplates, buildingGarrison.capacityRatio);
};

/**
 * Spawn new groups if old ones were wiped out.
 */
Trigger.prototype.KingInTheNorth_City_SpawnCityPatrolGroups = function()
{
    // Never spawn in a part of the city whose source building was destroyed or
    // captured since the previous patrol cycle.
    this.kingInTheNorth_city_patrolGroupSpawnPoints = this.kingInTheNorth_city_patrolGroupSpawnPoints.filter(ent =>
    {
        let cmpOwnership = Engine.QueryInterface(ent, IID_Ownership);
        return TriggerHelper.IsInWorld(ent) &&
            cmpOwnership && cmpOwnership.GetOwner() == kingInTheNorth_city_playerID;
    });

    if (!this.kingInTheNorth_city_patrolGroupSpawnPoints.length)
        return;

    let time = TriggerHelper.GetMinutes();
    let targetGroupCount = kingInTheNorth_city_cityPatrolGroup_count(time);
    if (this.kingInTheNorth_city_escalatingDefense_started)                                                                             /* Escalating defense */
        targetGroupCount = targetGroupCount * (0.5 + this.GetDifficulty() / 3);
    let groupCount = Math.floor(Math.max(0, targetGroupCount) - this.kingInTheNorth_city_patrolingUnits.length);

    this.debugLog("Spawning " + groupCount + " city patrol groups at " +
        this.kingInTheNorth_city_patrolGroupSpawnPoints.length + " remaining spawn points, " +
        this.kingInTheNorth_city_patrolingUnits.length + " groups exist");

    this.KingInTheNorth_City_SpawnCityPatrolGroups_raw(time, groupCount)

    let next_time = kingInTheNorth_city_cityPatrolGroup_interval(time) * 60 * 1000;
    if (this.kingInTheNorth_city_escalatingDefense_started)                                                                             /* Escalating defense */
        // Twice the previous alarm interval: 2/3 instead of 1/3 of normal.
        next_time = next_time * 2 / 3;
    
    this.DoAfterDelay(next_time, "KingInTheNorth_City_SpawnCityPatrolGroups", {});
};

Trigger.prototype.KingInTheNorth_City_SpawnCityPatrolGroups_raw = function(time, groupCount)
{
    for (let i = 0; i < groupCount; ++i)
    {
        let spawnEnt = pickRandom(this.kingInTheNorth_city_patrolGroupSpawnPoints);
        let unitComposition = sanitizeTemplateComposition(
            kingInTheNorth_city_cityPatrolGroup_balancing.unitComposition(time, this.kingInTheNorth_city_heroes));

        if (!unitComposition.length)
        {
            this.debugLog("Skipping city patrol spawn because no valid templates were found.");
            continue;
        }

        let templateCounts = TriggerHelper.BalancedTemplateComposition(
            unitComposition,
            kingInTheNorth_city_cityPatrolGroup_balancing.unitCount(time));

        this.debugLog(uneval(templateCounts));

        let groupEntities = this.KingInTheNorth_City_SpawnTemplates(spawnEnt, templateCounts);

        this.kingInTheNorth_city_patrolingUnits.push(groupEntities);

        for (let ent of groupEntities)
            TriggerHelper.SetUnitStance(ent, "defensive");

        TriggerHelper.SetUnitFormation(kingInTheNorth_city_playerID, groupEntities, pickRandom(kingInTheNorth_city_formations));

        for (let patrolTarget of shuffleArray(this.GetTriggerPoints(kingInTheNorth_city_cityPatrolGroup_triggerPointPath)))
        {
            let pos = TriggerHelper.GetEntityPosition2D(patrolTarget);
            ProcessCommand(kingInTheNorth_city_playerID, {
                "type": "patrol",
                "entities": groupEntities,
                "x": pos.x,
                "z": pos.y,
                "targetClasses": {
                    "attack": kingInTheNorth_city_cityPatrolGroup_balancing.targetClasses()
                },
                "queued": true,
                "allowCapture": false
            });
        }
    }
}

Trigger.prototype.KingInTheNorth_City_SpawnTemplates = function(spawnEnt, templateCounts)
{
    let groupEntities = [];

    for (let templateName in templateCounts)
    {
        let ents = TriggerHelper.SpawnUnits(spawnEnt, templateName, templateCounts[templateName], kingInTheNorth_city_playerID);

        groupEntities = groupEntities.concat(ents);

        if (kingInTheNorth_city_templates.heroes.indexOf(templateName) != -1 && ents[0])
            this.kingInTheNorth_city_heroes.push(ents[0]);
    }

    return groupEntities;
};

/**
 * Spawn a group of attackers at every remaining building.
 */
Trigger.prototype.KingInTheNorth_City_SpawnAttackerGroups = function(data)
{
    if (data && data.attackTimerID && data.attackTimerID != this.kingInTheNorth_city_attackTimerID)
        return;

    if (!this.kingInTheNorth_city_attackerGroupSpawnPoints)
        return;

    // Ownership changes normally remove destroyed or captured spawn buildings.
    // Filter once more at wave time so stale entity IDs can never spawn units.
    this.kingInTheNorth_city_attackerGroupSpawnPoints = this.kingInTheNorth_city_attackerGroupSpawnPoints.filter(ent =>
    {
        let cmpOwnership = Engine.QueryInterface(ent, IID_Ownership);
        return TriggerHelper.IsInWorld(ent) &&
            cmpOwnership && cmpOwnership.GetOwner() == kingInTheNorth_city_playerID;
    });

    let time = TriggerHelper.GetMinutes();
    if (data && data.skipAttack)
    {
        this.debugLog("Skipping first attacker wave.");
        this.KingInTheNorth_City_StartAttackTimer(kingInTheNorth_city_attackInterval(time, this.GetDifficulty()));
        return;
    }

    this.KingInTheNorth_City_StartAttackTimer(kingInTheNorth_city_attackInterval(time, this.GetDifficulty()));

    this.debugLog("Attacker wave (at most " + (kingInTheNorth_city_maxPopulation - this.kingInTheNorth_city_attackerUnits.length) + " attackers)");

    let activePlayers = Engine.QueryInterface(SYSTEM_ENTITY, IID_PlayerManager).GetActivePlayers();
    let playerEntities = activePlayers.map(playerID =>
        TriggerHelper.GetEntitiesByPlayer(playerID).filter(TriggerHelper.IsInWorld));

    this.KingInTheNorth_LogTargetPool("wave_units", playerEntities, "Unit+!Ship");
    this.KingInTheNorth_LogTargetPool("wave_structures", playerEntities, "Structure");
    let punitivePlayerIndex = data && data.wallBreach ?
        activePlayers.indexOf(this.kingInTheNorth_city_escalationPlayer) : -1;
    let punitivePlayerEntities = punitivePlayerIndex == -1 ? [] : [playerEntities[punitivePlayerIndex]];

    let patrolPoints = this.GetTriggerPoints(kingInTheNorth_city_attackerGroup_triggerPointPatrol);
    
    let groupSizeFactor = kingInTheNorth_city_attackerGroup_sizeFactor(
        activePlayers.length,
        this.numInitialSpawnPoints,
        this.GetDifficulty());
    if (punitivePlayerIndex != -1)
        this.debugLog("Splitting wall-breach counterattack 50/50 for player " + this.kingInTheNorth_city_escalationPlayer + ".");

    let totalSpawnCount = 0;
    let assignOddUnitToPunitiveHalf = false;
    let randomAssignedCount = 0;
    let punitiveAssignedCount = 0;
    for (let spawnPointBalancing of kingInTheNorth_city_attackerGroup_balancing)
    {
        let randomTargets = playerEntities.reduce((allTargets, playerEnts, index) =>
        {
            let classes = spawnPointBalancing.targetClasses();
            let eligible = TriggerHelper.MatchEntitiesByClass(playerEnts, classes);
            this.KingInTheNorth_Log("eligible_targets", {
                "player": activePlayers[index], "classes": classes,
                "spawnClasses": spawnPointBalancing.buildingClasses,
                "eligible": eligible.length, "sampled": Math.min(10, eligible.length)
            });
            return allTargets.concat(shuffleArray(eligible).slice(0, 10));
        }, []);
        let punitiveTargets = punitivePlayerEntities.reduce((allTargets, playerEnts) =>
            allTargets.concat(shuffleArray(TriggerHelper.MatchEntitiesByClass(playerEnts, spawnPointBalancing.targetClasses())).slice(0, 10)), []);

        this.KingInTheNorth_LogPool("wave_sample", randomTargets);
        this.KingInTheNorth_LogPool("punitive_sample", punitiveTargets);
        if (!randomTargets.length)
            continue;

        for (let spawnEnt of TriggerHelper.MatchEntitiesByClass(this.kingInTheNorth_city_attackerGroupSpawnPoints, spawnPointBalancing.buildingClasses))
        {
            let unitCount = groupSizeFactor * spawnPointBalancing.unitCount(time);
            
            // Re-use the "formation" information to ignore the kingInTheNorth_city_maxPopulation for siege engines
            // They are very difficult to defeat when mixed with fighting units
            let formation = pickRandom(spawnPointBalancing.formations);
            if (formation)
                unitCount = Math.min(kingInTheNorth_city_maxPopulation - this.kingInTheNorth_city_attackerUnits.length, unitCount);

            // Spawn between 0 and 1 siege engines per stable in a 1v1 on a normal mapsize at the beginning
            unitCount = Math.floor(unitCount) + (randBool(unitCount % 1) ? 1 : 0);

            if (unitCount <= 0)
                continue;

            let unitComposition = sanitizeTemplateComposition(
                spawnPointBalancing.unitComposition(time, this.kingInTheNorth_city_heroes));

            if (!unitComposition.length)
            {
                this.debugLog("Skipping attacker spawn at " + spawnEnt + " because no valid templates were found.");
                continue;
            }

            let templateCounts = TriggerHelper.BalancedTemplateComposition(unitComposition, unitCount);

            totalSpawnCount += unitCount;

            this.debugLog("Spawning " + unitCount + " attackers at " + uneval(spawnPointBalancing.buildingClasses) + " " +
                spawnEnt + ":\n" + uneval(templateCounts));

            if (dryRun)
                continue;

            let spawnedEntities = this.KingInTheNorth_City_SpawnTemplates(spawnEnt, templateCounts);

            this.kingInTheNorth_city_attackerUnits = this.kingInTheNorth_city_attackerUnits.concat(spawnedEntities);

            let targetAssignments;
            if (punitiveTargets.length)
            {
                let punitiveCount = Math.floor(spawnedEntities.length / 2);
                if (spawnedEntities.length % 2)
                {
                    if (assignOddUnitToPunitiveHalf)
                        ++punitiveCount;
                    assignOddUnitToPunitiveHalf = !assignOddUnitToPunitiveHalf;
                }
                const randomEntities = spawnedEntities.slice(0, spawnedEntities.length - punitiveCount);
                const punitiveEntities = spawnedEntities.slice(spawnedEntities.length - punitiveCount);
                randomAssignedCount += randomEntities.length;
                punitiveAssignedCount += punitiveEntities.length;
                targetAssignments = [
                    { "entities": randomEntities, "targets": randomTargets },
                    { "entities": punitiveEntities, "targets": punitiveTargets }
                ].filter(assignment => assignment.entities.length);
            }
            else
            {
                randomAssignedCount += spawnedEntities.length;
                targetAssignments = [{ "entities": spawnedEntities, "targets": randomTargets }];
            }

            // Onagers must remain deployed while bombarding their target. A
            // patrol order would make them pack after every shot to resume
            // moving, only to unpack again when they reacquire the same target.
            for (let assignment of targetAssignments)
            {
                let onagers = assignment.entities.filter(ent => this.KingInTheNorth_City_IsOnager(ent));
                assignment.entities = assignment.entities.filter(ent => !this.KingInTheNorth_City_IsOnager(ent));
                this.KingInTheNorth_City_SendOnagersToTargets(onagers, assignment.targets);
            }
            targetAssignments = targetAssignments.filter(assignment => assignment.entities.length);

            if (formation)
                for (let assignment of targetAssignments)
                    TriggerHelper.SetUnitFormation(kingInTheNorth_city_playerID, assignment.entities, formation);

            let entityGroups = formation ? targetAssignments : targetAssignments.reduce(
                (groups, assignment) => groups.concat(assignment.entities.map(ent => ({
                    "entities": [ent],
                    "targets": assignment.targets
                }))), []);
            for (let i = 0; i < kingInTheNorth_city_patrolPointCount; ++i)
                for (let assignment of entityGroups)
                {
                    let target = pickRandom(i == 0 ? assignment.targets : patrolPoints);
                    if (i == 0)
                        this.KingInTheNorth_LogAssignment(assignment.targets === punitiveTargets ? "punitive" : "wave", target, assignment.entities);
                    let pos = TriggerHelper.GetEntityPosition2D(target);
                    ProcessCommand(kingInTheNorth_city_playerID, {
                        "type": "patrol",
                        "entities": assignment.entities,
                        "x": pos.x,
                        "z": pos.y,
                        "targetClasses": {
                            "attack": spawnPointBalancing.targetClasses()
                        },
                        "queued": true,
                        "allowCapture": false
                    });
                }
        }
    }

    this.debugLog("Total attackers: " + totalSpawnCount);
    if (data && data.wallBreach)
        this.debugLog("Wall-breach troop assignment: " + punitiveAssignedCount +
            " punitive, " + randomAssignedCount + " random.");
    
    if (this.kingInTheNorth_city_escalatingDefense_started)                                                         // Escalating defense upgrade == flooding defense
    {
        // The first breach is punished with 70 extra rams; later breaches with 50.
        if (data && data.wallBreach &&
            this.kingInTheNorth_city_attackerGroupSpawnPoints.length &&
            kingInTheNorth_city_templates.siege_ram.length)
        {
            let ramTemplate = pickRandom(kingInTheNorth_city_templates.siege_ram);
            let ramEntities = [];
            let ramCount = data.ramCount || 50;

            for (let i = 0; i < ramCount; ++i)
            {
                let spawnEnt = pickRandom(this.kingInTheNorth_city_attackerGroupSpawnPoints);
                let spawnedRam = TriggerHelper.SpawnUnits(spawnEnt, ramTemplate, 1, kingInTheNorth_city_playerID);
                if (!spawnedRam.length)
                    continue;

                ramEntities = ramEntities.concat(spawnedRam);
            }

            this.debugLog("Spawning " + ramEntities.length + " escalating defense rams.");
            this.debugLog("Wall-breach ram assignment: " + Math.floor(ramEntities.length / 2) +
                " punitive, " + Math.ceil(ramEntities.length / 2) + " random.");
            this.kingInTheNorth_city_attackerUnits = this.kingInTheNorth_city_attackerUnits.concat(ramEntities);
            let ramTargetClasses = "Structure";
            let siegeBalancing = kingInTheNorth_city_attackerGroup_balancing.find(
                spawnPointBalancing => spawnPointBalancing.buildingClasses.includes("Arsenal"));
            if (siegeBalancing && siegeBalancing.targetClasses)
                ramTargetClasses = siegeBalancing.targetClasses();

            // Half the rams punish the breaching player; the other half choose
            // individual random targets across all active players.
            let ramTargets = playerEntities.reduce((allTargets, playerEnts) =>
                allTargets.concat(shuffleArray(TriggerHelper.MatchEntitiesByClass(playerEnts, ramTargetClasses)).slice(0, 10)), []);
            let punitiveRamTargets = punitivePlayerEntities.reduce((allTargets, playerEnts) =>
                allTargets.concat(shuffleArray(TriggerHelper.MatchEntitiesByClass(playerEnts, ramTargetClasses)).slice(0, 10)), []);
            this.KingInTheNorth_LogPool("ram_sample", ramTargets);
            this.KingInTheNorth_LogPool("punitive_ram_sample", punitiveRamTargets);
            if (ramTargets.length)
                for (let i = 0; i < ramEntities.length; ++i)
                {
                    let punitive = i < Math.floor(ramEntities.length / 2) && punitiveRamTargets.length;
                    let target = pickRandom(punitive ? punitiveRamTargets : ramTargets);
                    this.KingInTheNorth_LogAssignment(punitive ? "punitive_ram" : "random_ram", target, [ramEntities[i]]);
                    ProcessCommand(kingInTheNorth_city_playerID, {
                        "type": "attack",
                        "entities": [ramEntities[i]],
                        "target": target,
                        "queued": false,
                        "allowCapture": false
                    });
                }
            else
                this.KingInTheNorth_City_SendEntitiesToRandomAttack(playerEntities, patrolPoints, ramEntities, false);

        }

        // Now also send all existing patroling groups towards players
        for (let groupEntities of this.kingInTheNorth_city_patrolingUnits)
        {
            this.KingInTheNorth_City_PrepareEntitiesForRandomAttack(groupEntities);
            this.KingInTheNorth_City_SendEntitiesToRandomAttack(playerEntities, patrolPoints, groupEntities, false);
        }
    }

    this.kingInTheNorth_city_punitiveWavePending = false;
};

Trigger.prototype.KingInTheNorth_City_PrepareEntitiesForRandomAttack = function(groupEntities)
{
    for (let ent of groupEntities)
        TriggerHelper.SetUnitStance(ent, "aggressive");
   
    TriggerHelper.SetUnitFormation(kingInTheNorth_city_playerID, groupEntities, pickRandom(kingInTheNorth_city_formations));
}


Trigger.prototype.KingInTheNorth_City_SendEntitiesToRandomAttack = function(playerEntities, patrolPoints, groupEntities, queued)
{
    let targets = playerEntities.reduce((allTargets, playerEnts) =>
        allTargets.concat(shuffleArray(TriggerHelper.MatchEntitiesByClass(playerEnts, "Unit+!Ship")).slice(0, 10)), []);
    if (!targets.length)
        return;

    this.KingInTheNorth_LogTargetPool("mobile", playerEntities, "Unit+!Ship");
    let target = pickRandom(randBool(0.9) ? targets : patrolPoints);
    this.KingInTheNorth_LogAssignment("mobile", target, groupEntities);
    let pos = TriggerHelper.GetEntityPosition2D(target);
    ProcessCommand(kingInTheNorth_city_playerID, {
        "type": pickRandom(["walk", "attack-walk", "patrol", "patrol", "patrol"]),  // Some units shall ignore the player's troops in city
        "entities": groupEntities,
        "x": pos.x,
        "z": pos.y,
        "targetClasses": {
            "attack": "Unit+!Ship"
        },
        "queued": queued,
        "allowCapture": false
    });
}

Trigger.prototype.KingInTheNorth_City_SendOnagersToTargets = function(onagers, targets)
{
    if (!targets.length)
        return;

    this.KingInTheNorth_LogPool("onager_sample", targets);
    for (let onager of onagers)
    {
        let target = pickRandom(targets);
        this.KingInTheNorth_LogAssignment("onager", target, [onager]);
        ProcessCommand(kingInTheNorth_city_playerID, {
            "type": "attack",
            "entities": [onager],
            "target": target,
            "queued": false,
            "allowCapture": false
        });
    }
};

Trigger.prototype.KingInTheNorth_City_SendOnagersToRandomAttack = function(playerEntities, onagers)
{
    this.KingInTheNorth_LogTargetPool("onager_structures", playerEntities, "Structure");
    let targets = playerEntities.reduce((allTargets, playerEnts) =>
        allTargets.concat(shuffleArray(
            TriggerHelper.MatchEntitiesByClass(playerEnts, "Structure")).slice(0, 10)), []);
    this.KingInTheNorth_City_SendOnagersToTargets(onagers, targets);
};

Trigger.prototype.KingInTheNorth_City_StartAttackTimer = function(delay, skipAttack)
{
    let nextAttack = delay * 60 * 1000;
    ++this.kingInTheNorth_city_attackTimerID;

    Engine.QueryInterface(SYSTEM_ENTITY, IID_GuiInterface).AddTimeNotification({
        "message": markForTranslation("Vercingetorix will attack in %(time)s!"),
        "players": [-1, 0],
        "translateMessage": true
    }, nextAttack);

    this.DoAfterDelay(nextAttack, "KingInTheNorth_City_SpawnAttackerGroups", {
        "attackTimerID": this.kingInTheNorth_city_attackTimerID,
        "skipAttack": !!skipAttack
    });
};

Trigger.prototype.KingInTheNorth_City_CityExpansion = function()
{
    // This callback represents an expansion that was already commissioned.
    // Let it finish after a breach, but only schedule another one while city
    // expansion is still enabled.
    if (this.kingInTheNorth_city_cityExpansionEnabled)
        this.KingInTheNorth_City_StartCityExpansionTimer(kingInTheNorth_city_cityExpansionInterval(this.GetDifficulty()));

    this.KingInTheNorth_City_OwnershipChange_RebuildCity_core();
}


Trigger.prototype.KingInTheNorth_City_StartCityExpansionTimer = function(delay)
{
    if (!this.kingInTheNorth_city_cityExpansionEnabled)
        return;

    this.debugLog("KingInTheNorth_City_StartCityExpansionTimer")
    this.debugLog(delay)
    let nextCityExpansion = delay * 60 * 1000;
    this.debugLog(nextCityExpansion)

    Engine.QueryInterface(SYSTEM_ENTITY, IID_GuiInterface).AddTimeNotification({
        "message": markForTranslation("Vercingetorix will expand city in %(time)s!"),
        "players": [-1, 0],
        "translateMessage": true
    }, nextCityExpansion);
    
    this.DoAfterDelay(nextCityExpansion, "KingInTheNorth_City_CityExpansion", {});
};

/**
 * Keep track of heroes, so that each of them remains unique.
 * Keep track of spawn points, as only there units should be spawned.
 */
Trigger.prototype.KingInTheNorth_City_OwnershipChange_KeepTrackOfUnits = function(data)
{
    let trackedEntityArrays = [
        this.kingInTheNorth_city_heroes,
        this.kingInTheNorth_city_patrolGroupSpawnPoints,
        this.kingInTheNorth_city_attackerGroupSpawnPoints,
        this.kingInTheNorth_city_attackerUnits,
        ...this.kingInTheNorth_city_patrolingUnits,
    ];

    for (let array of trackedEntityArrays)
    {
        let idx = array.indexOf(data.entity);
        if (idx != -1)
            array.splice(idx, 1);
    }

    this.kingInTheNorth_city_patrolingUnits = this.kingInTheNorth_city_patrolingUnits.filter(entities => entities.length);
}

Trigger.prototype.KingInTheNorth_City_StartEscalatingDefense = function(showNotifications)
{
    if (showNotifications && !this.kingInTheNorth_city_escalatingDefense_notificationsShown)
    {
        Engine.QueryInterface(SYSTEM_ENTITY, IID_GuiInterface).PushNotification({
            "message": "Stadtwache: Vercingetorix! Der Feind ist in die Stadt eingedrungen",
            "translateMessage": false
        });

        Engine.QueryInterface(SYSTEM_ENTITY, IID_GuiInterface).PushNotification({
            "message": "Vercingetorix: Bewaffnet jeden Mann und jede Frau!",
            "translateMessage": false
        });

        this.kingInTheNorth_city_escalatingDefense_notificationsShown = true;
    }

    if (this.kingInTheNorth_city_escalatingDefense_started)
        return;

    this.kingInTheNorth_city_escalatingDefense_started = true;

    // Make an immediate spawning of a lot of city patrol groups. Will be later only filled up to lower numbers bc otherwise it is impossible
    if (this.kingInTheNorth_city_patrolGroupSpawnPoints.length)
        this.KingInTheNorth_City_SpawnCityPatrolGroups_raw(TriggerHelper.GetMinutes(), this.GetDifficulty() * 10);
}

Trigger.prototype.KingInTheNorth_City_CollapseInitialWalls = function()
{
    if (this.kingInTheNorth_city_escalatingDefense_wallsCollapsed)
        return;

    this.kingInTheNorth_city_escalatingDefense_wallsCollapsed = true;

    let currentWalls = TriggerHelper.GetPlayerEntitiesByClass(kingInTheNorth_city_playerID, "Wall");
    let collapsedWalls = 0;
    for (let wall of this.kingInTheNorth_city_escalatingDefense_walls)
    {
        if (!currentWalls.includes(wall))
            continue;

        Engine.DestroyEntity(wall);
        ++collapsedWalls;
    }

    warn("King in the North city collapsed " + collapsedWalls + " initial walls after breach.");
    this.debugLog("Collapsed " + collapsedWalls + " King in the North city walls after breach.");
}

Trigger.prototype.KingInTheNorth_City_OwnershipChange_DetectEscalatingDefense = function(data)                                                    /* Escalating defense */
{
    /* Check if the lost entity is one of the initial walls */
    if (!this.kingInTheNorth_city_escalatingDefense_walls.includes(data.entity))
        return;

    let currentWalls = TriggerHelper.GetPlayerEntitiesByClass(kingInTheNorth_city_playerID, "Wall");
    let numDestroyedWalls = 0
    for (let w of this.kingInTheNorth_city_escalatingDefense_walls)
    {
        if (!currentWalls.includes(w))
            numDestroyedWalls += 1
    }

    let wallCountChanged = this.kingInTheNorth_city_escalatingDefense_lastNumDestroyedWalls != numDestroyedWalls;
    this.kingInTheNorth_city_escalatingDefense_lastNumDestroyedWalls = numDestroyedWalls;
    
    if (numDestroyedWalls < 1)
        return;

    // Only the first wall loss starts the special punitive counterattack.
    // Further wall losses leave the ordinary timed attack cycle untouched.
    if (this.kingInTheNorth_city_escalatingDefense_counterattackStarted &&
        !kingInTheNorth_city_repeatWallBreachCounterattacks)
        return;

    if (wallCountChanged)
        Engine.QueryInterface(SYSTEM_ENTITY, IID_GuiInterface).PushNotification({
            "message": "Alarm! Alarm!",
            "translateMessage": false
        });

    if (this.kingInTheNorth_city_cityExpansionEnabled)
    {
        this.kingInTheNorth_city_cityExpansionEnabled = false;
        this.debugLog("City expansion disabled after the first wall breach.");
    }

    this.KingInTheNorth_City_StartEscalatingDefense(true);
    this.kingInTheNorth_city_escalationPlayer = data.to > 0 ?
        data.to : this.kingInTheNorth_kills && this.kingInTheNorth_kills[data.entity] ||
        this.kingInTheNorth_wallHits && this.kingInTheNorth_wallHits[data.entity] ||
        this.kingInTheNorth_city_wallAttackers[data.entity] || 0;
    this.KingInTheNorth_Log("wall_breach", {
        "target": data.entity, "player": this.kingInTheNorth_city_escalationPlayer,
        "killer": this.kingInTheNorth_kills && this.kingInTheNorth_kills[data.entity],
        "lastHit": this.kingInTheNorth_wallHits && this.kingInTheNorth_wallHits[data.entity],
        "lastCommand": this.kingInTheNorth_city_wallAttackers[data.entity]
    });
    if (typeof this.KingInTheNorth_FirstWallBreached == "function")
        this.KingInTheNorth_FirstWallBreached(this.kingInTheNorth_city_escalationPlayer);
    this.kingInTheNorth_city_punitiveWavePending = this.kingInTheNorth_city_escalationPlayer > 0;
    if (this.kingInTheNorth_city_punitiveWavePending)
        this.debugLog("Wall breach attributed to player " + this.kingInTheNorth_city_escalationPlayer + ".");
    this.kingInTheNorth_city_escalatingDefense_counterattackStarted = true;
    ++this.kingInTheNorth_city_wallBreachWaveCount;
    this.KingInTheNorth_City_SpawnAttackerGroups({
        "wallBreach": true,
        "ramCount": this.kingInTheNorth_city_wallBreachWaveCount == 1 ? 70 : 50
    });
}

Trigger.prototype.KingInTheNorth_City_OwnershipChange_DetectWin = function(data)
{
    if (this.kingInTheNorth_city_won)
        return;

    if (data.to <= 0)
        return;

    let cmpIdentity = Engine.QueryInterface(data.entity, IID_Identity);
    if (!cmpIdentity || !MatchesClassList(cmpIdentity.GetClassesList(), "Wonder"))
        return;

    if (kingInTheNorth_city_wonderCaptureMode == "central_spawn_points")
		// King in the North is won exclusively by clearing all northern spawn
		// points. Wonders never provide an alternate victory path.
		return;

    Engine.QueryInterface(SYSTEM_ENTITY, IID_GuiInterface).PushNotification({
        "message": "Das Wunder wurde eingenommen!"
    });
    TriggerHelper.SetPlayerWon(
        data.to,
        n => markForPluralTranslation(
            "%(lastPlayer)s haben gewonnen (das Wunder wurde eingenommen).",
            "%(players)s und %(lastPlayer)s haben gewonnen (das Wunder wurde eingenommen).",
            n),
        n => markForPluralTranslation(
            "%(lastPlayer)s wurden besiegt.",
            "%(players)s und %(lastPlayer)s wurden besiegt.",
            n));
    this.kingInTheNorth_city_won = true;
}

Trigger.prototype.KingInTheNorth_City_OwnershipChange_RebuildCity = function(data)
{
    if (!kingInTheNorth_city_rebuildCityAfterDestruction)
        return;
    
    if (-1 == this.kingInTheNorth_city_attackerGroupSpawnPoints.indexOf(data.entity))
        return;
    if (-1 == this.kingInTheNorth_city_patrolGroupSpawnPoints.indexOf(data.entity))
        return;

    this.KingInTheNorth_City_OwnershipChange_RebuildCity_core()
}

Trigger.prototype.KingInTheNorth_City_OwnershipChange_RebuildCity_core = function()
{
    this.debugLog("KingInTheNorth_City_OwnershipChange_RebuildCity_core")
    const temple = "structures/" + kingInTheNorth_city_civ + "/temple";
    const fortress = "structures/" + kingInTheNorth_city_civ + "/fortress";
    const civic = "structures/" + kingInTheNorth_city_civ + "/civil_centre";
    const barrack = "structures/" + kingInTheNorth_city_civ + "/barracks";
    const stable = "structures/" + kingInTheNorth_city_civ + "/stable";
    const arsenal = "structures/" + kingInTheNorth_city_civ + "/arsenal";
    const rebuild_templates = [
        civic, civic,
        fortress, fortress,
        temple, temple, temple,
        stable, stable, stable, stable,
        barrack, barrack, barrack, barrack,
        arsenal, arsenal
    ];
    
    let rebuildCitySpeed = 
    [
        [1],                 /* Very easy */
        [1, 1, 1, 2],        /* Easy */
        [1, 1, 2, 2],        /* Medium */
        [1, 2, 2, 2, 3],     /* Hard */
        [2, 2, 2, 3, 3],     /* Very hard */
    ];
        
    /* For every destructed building, try to construct a few new */
    let nNewBuildings = pickRandom(rebuildCitySpeed[this.GetDifficulty() - 1]);
    for (let i = 0; i < nNewBuildings; i ++)
        this.KingInTheNorth_City_rebuildCity_PlaceAndConstruct(pickRandom(rebuild_templates), 10);
}

Trigger.prototype.KingInTheNorth_City_OwnershipChange = function(data)
{
    if (data.from != 0) /* Only pass if Gaia units died */
        return;
    this.KingInTheNorth_City_OwnershipChange_DetectWin(data);
    this.KingInTheNorth_City_OwnershipChange_DetectEscalatingDefense(data);
    this.KingInTheNorth_City_OwnershipChange_RebuildCity(data);
    this.KingInTheNorth_City_OwnershipChange_KeepTrackOfUnits(data);

    if (kingInTheNorth_city_wonderCaptureMode == "central_spawn_points" &&
        !this.kingInTheNorth_phaseTwoActive &&
        !this.kingInTheNorth_city_attackerGroupSpawnPoints.length &&
        typeof this.KingInTheNorth_Activate == "function")
        this.KingInTheNorth_Activate(data.to);
};

// Explicit interface for the separate northern phase trigger script. Random-map
// trigger files have separate lexical scopes even though their prototypes share
// the same simulation global object.
globalThis.KingInTheNorthCityAPI = {
    "playerID": kingInTheNorth_city_playerID,
    "attackerBalancing": kingInTheNorth_city_attackerGroup_balancing,
    "templates": kingInTheNorth_city_templates,
    "formations": kingInTheNorth_city_formations,
    "sanitizeTemplateComposition": sanitizeTemplateComposition
};

{
    Engine.QueryInterface(SYSTEM_ENTITY, IID_Trigger).RegisterTrigger("OnInitGame", "KingInTheNorth_City_Init", { "enabled": true });
}
