/**
 * Two-stage circular scenario. Players build in canal-separated southern
 * sectors, break through the central city, then enter the fortified north.
 */

Engine.LoadLibrary("rmgen");
Engine.LoadLibrary("rmgen-common");
Engine.LoadLibrary("rmbiome");

export function* generateMap(mapSettings)
{
	// Keep the lobby-selected biome in the players' southern homeland. The
	// northern campaign receives a fixed snow overlay below.
	setBiome(mapSettings.Biome);

	const tMain = g_Terrains.mainTerrain;
	const tForestFloor1 = g_Terrains.forestFloor1;
	const tForestFloor2 = g_Terrains.forestFloor2;
	const tCliff = g_Terrains.cliff;
	const tHill = g_Terrains.hill;
	const tRoad = g_Terrains.road;
	const tRoadWild = g_Terrains.roadWild;
	const tDirt = g_Terrains.tier1Terrain;
	const tShore = g_Terrains.shore || tRoadWild;
	const tNorthMain = ["alpine_snow_a", "alpine_snow_b"];
	const tNorthForestFloor = "alpine_forrestfloor_snow";
	const tNorthDirt = "alpine_dirt_snow";
	const tNorthCliff = "alpine_cliff_snow";
	const tNorthHill = "alpine_snow_rocky";
	const oNorthTree = "gaia/tree/pine_w";
	const oNorthMainHuntableAnimal = "gaia/fauna_deer";
	const oNorthSecondaryHuntableAnimal = "gaia/fauna_rabbit";

	const oTree1 = g_Gaia.tree1;
	const oTree2 = g_Gaia.tree2;
	const oTree4 = g_Gaia.tree4;
	const oFruitBush = g_Gaia.fruitBush;
	const oMainHuntableAnimal = g_Gaia.mainHuntableAnimal;
	const oSecondaryHuntableAnimal = g_Gaia.secondaryHuntableAnimal;
	const oStoneLarge = g_Gaia.stoneLarge;
	const oStoneSmall = g_Gaia.stoneSmall;
	const oMetalLarge = g_Gaia.metalLarge;
	const oMetalSmall = g_Gaia.metalSmall;

	const heightLand = 3;
	const heightMountain = 34;
	const heightChannel = -5;
	globalThis.g_Map = new RandomMap(heightLand, tMain);

	const mapCenter = g_Map.getCenter();
	const mapBounds = g_Map.getBounds();
	const mapSize = g_Map.getSize();
	const numPlayers = getNumPlayers();
	// Keep the city compact, but give its dense rings more room than before.
	const cityRadius = fractionToTiles(0.115 * 2 / 3 * 1.2);
	const sectorBoundaryInnerRadius = cityRadius + 2;
	const southernSectorCount = 5;
	const northFortCenter = Vector2D.add(mapCenter, new Vector2D(0, fractionToTiles(0.405)));

	const clPlayer = g_Map.createTileClass();
	const clBaseResource = g_Map.createTileClass();
	const clMountain = g_Map.createTileClass();
	const clWater = g_Map.createTileClass();
	const clCity = g_Map.createTileClass();
	const clWall = g_Map.createTileClass();
	const clRoad = g_Map.createTileClass();
	const clForest = g_Map.createTileClass();
	const clDirt = g_Map.createTileClass();
	const clRock = g_Map.createTileClass();
	const clMetal = g_Map.createTileClass();
	const clFood = g_Map.createTileClass();
	const clNorth = g_Map.createTileClass();
	const clSouth = g_Map.createTileClass();

	createArea(
		new ConvexPolygonPlacer([
			new Vector2D(mapBounds.left, mapBounds.top),
			new Vector2D(mapBounds.right, mapBounds.top),
			new Vector2D(mapBounds.right, mapCenter.y),
			new Vector2D(mapBounds.left, mapCenter.y)
		], Infinity),
		[
			new TerrainPainter(tNorthMain),
			new TileClassPainter(clNorth)
		]);
	createArea(
		new ConvexPolygonPlacer([
			new Vector2D(mapBounds.left, mapCenter.y),
			new Vector2D(mapBounds.right, mapCenter.y),
			new Vector2D(mapBounds.right, mapBounds.bottom),
			new Vector2D(mapBounds.left, mapBounds.bottom)
		], Infinity),
		new TileClassPainter(clSouth));

	// Players occupy adjacent sectors across the southern semicircle.
	const playerIDs = shuffleArray(sortAllPlayers());
	const playerRadius = fractionToTiles(0.32);
	const playerAngles = playerIDs.map((id, i) =>
		-Math.PI + (i + 0.5) * Math.PI / southernSectorCount);
	const playerPositions = playerAngles.map(angle =>
		Vector2D.add(mapCenter, new Vector2D(playerRadius, 0).rotate(-angle)));
	placePlayerBases({
		"PlayerPlacement": [playerIDs, playerPositions],
		"PlayerTileClass": clPlayer,
		"BaseResourceClass": clBaseResource,
		"Walls": false,
		"CityPatch": { "outerTerrain": tRoadWild, "innerTerrain": tRoad },
		"StartingAnimal": {},
		"Berries": { "template": oFruitBush },
		"Mines": { "types": [
			{ "template": oMetalLarge },
			{ "template": oStoneLarge }
		] },
		"Trees": { "template": oTree1, "count": scaleByMapSize(5, 18) }
	});

	yield 15;

	// The mountain diameter ends exactly at the central city wall. It cannot be
	// bypassed at the circular edge, so the city is the only land crossing.
	const mountainWidth = Math.max(5, scaleByMapSize(9, 16) - 10);
	for (let angle of [0, Math.PI])
	{
		const start = Vector2D.add(mapCenter, new Vector2D(cityRadius, 0).rotate(-angle));
		const end = Vector2D.add(mapCenter, new Vector2D(fractionToTiles(0.51), 0).rotate(-angle));
		createArea(
			new PathPlacer(start, end, mountainWidth, 0.15, 0.15, 0.1, -0.3),
			[
				new LayeredPainter([tCliff, tHill], [2]),
				new SmoothElevationPainter(ELEVATION_SET, heightMountain, 3),
				new TileClassPainter(clMountain)
			]);
	}

	// Five southern sectors are divided by navigable radial canals. Their mouths
	// stop at the city wall, while their outer ends extend beyond the circular
	// map boundary so players cannot pass around them at the rear.
	for (let i = 1; i < southernSectorCount; ++i)
	{
		const angle = -Math.PI + i * Math.PI / southernSectorCount;
		const start = Vector2D.add(mapCenter, new Vector2D(sectorBoundaryInnerRadius, 0).rotate(-angle));
		const end = Vector2D.add(mapCenter, new Vector2D(fractionToTiles(0.53), 0).rotate(-angle));
		createArea(
			new PathPlacer(start, end, scaleByMapSize(6, 11), 0.08, 0.15, 0.05, 0),
			[
				new TerrainPainter(tShore),
				new SmoothElevationPainter(ELEVATION_SET, heightChannel, 2),
				new TileClassPainter(clWater)
			]);
	}

	// Keep a narrow route through the middle of every southern sector. Forests
	// and resources avoid this class, giving siege engines a reliable passage.
	for (let i = 0; i < southernSectorCount; ++i)
	{
		const angle = -Math.PI + (i + 0.5) * Math.PI / southernSectorCount;
		const start = Vector2D.add(
			mapCenter, new Vector2D(fractionToTiles(0.48), 0).rotate(-angle));
		const end = Vector2D.add(
			mapCenter, new Vector2D(cityRadius + 2, 0).rotate(-angle));
		createArea(
			new PathPlacer(start, end, scaleByMapSize(4, 7), 0.1, 0.15, 0.05, 0),
			[
				new LayeredPainter([tRoadWild, tRoad], [2]),
				new SmoothElevationPainter(ELEVATION_SET, heightLand, 2),
				new TileClassPainter(clRoad)
			]);
	}

	// Central Iberian city, structurally close to Star Passes.
	createArea(
		new DiskPlacer(cityRadius, mapCenter),
		[
			new TerrainPainter(tRoadWild),
			new SmoothElevationPainter(ELEVATION_SET, heightLand, 2),
			new TileClassPainter(clCity)
		]);
	g_WallStyles.king_city = {
		"short": readyWallElement("uncapturable|structures/iber/wall_short"),
		"medium": readyWallElement("uncapturable|structures/iber/wall_medium"),
		"tower": readyWallElement("uncapturable|structures/iber/wall_tower"),
		"gate": readyWallElement("uncapturable|structures/iber/wall_gate"),
		"overlap": 0.05
	};
	const cityWalls = placeCircularWall(
		mapCenter, cityRadius, ["tower", "gate", "tower", "medium"],
		"king_city", 0, 0, 2 * Math.PI, true, 0, 0).filter(Boolean);
	createArea(new EntitiesObstructionPlacer(cityWalls, 0, Infinity), new TileClassPainter(clWall));

	const cityTemplates = [
		"structures/iber/civil_centre", "structures/iber/fortress",
		"structures/iber/temple", "structures/iber/barracks",
		"structures/iber/stable", "structures/iber/arsenal"
	];
	for (let ring of [
		{ "radius": cityRadius * 0.48, "count": 8 },
		{ "radius": cityRadius * 0.78, "count": 12 }
	])
		for (let i = 0; i < ring.count; ++i)
		{
			const angle = i * 2 * Math.PI / ring.count;
			g_Map.placeEntityPassable(
				cityTemplates[i % cityTemplates.length], 0,
				Vector2D.add(mapCenter, new Vector2D(ring.radius, 0).rotate(-angle)),
				-angle + Math.PI);
		}
	for (let i = 0; i < Math.max(12, numPlayers * 3); ++i)
	{
		const angle = i * 2 * Math.PI / Math.max(12, numPlayers * 3);
		g_Map.placeEntityPassable(
			"trigger/trigger_point_A", 0,
			Vector2D.add(mapCenter, new Vector2D(cityRadius * (i % 2 ? 0.35 : 0.65), 0).rotate(-angle)), 0);
	}
	for (let i = 0; i < Math.max(6, numPlayers); ++i)
	{
		const angle = -Math.PI + (i + 0.5) * Math.PI / Math.max(6, numPlayers);
		g_Map.placeEntityPassable(
			"trigger/trigger_point_B", 0,
			Vector2D.add(mapCenter, new Vector2D(fractionToTiles(0.27), 0).rotate(-angle)), 0);
	}

	// Alternating mountain bars force a winding northern advance.
	// Keep the winding approach, but omit the former northernmost bar at 0.35:
	// it crossed the fortress and divided the northern city itself.
	const barYs = [0.19, 0.28].map(value => fractionToTiles(value));
	for (let i = 0; i < barYs.length; ++i)
	{
		const y = mapCenter.y + barYs[i];
		// Alternate openings at the extreme western/eastern playable edge so
		// armies must traverse almost the full width of the north.
		const usableHalfWidth = Math.sqrt(0.47 * 0.47 - [0.19, 0.28][i] ** 2);
		const gapX = mapCenter.x + (i % 2 ? -1 : 1) *
			fractionToTiles(usableHalfWidth - 0.025);
		for (let endpoints of [
			[mapBounds.left, gapX - scaleByMapSize(12, 20)],
			[gapX + scaleByMapSize(12, 20), mapBounds.right]
		])
			createArea(
				new PathPlacer(
					new Vector2D(endpoints[0], y), new Vector2D(endpoints[1], y),
					mountainWidth, 0.1, 0.15, 0.1, -0.2),
				[
					new LayeredPainter([tNorthCliff, tNorthHill], [2]),
					new SmoothElevationPainter(ELEVATION_SET, heightMountain, 3),
					new TileClassPainter(clMountain)
				]);
	}

	// Two concentric walls form the northern edge fortress. A former third,
	// outer ring reached too far north and cut through the usable city area.
	g_WallStyles.north_fort = {
		"short": readyWallElement("uncapturable|structures/iber/wall_short"),
		"medium": readyWallElement("uncapturable|structures/iber/wall_medium"),
		"tower": readyWallElement("uncapturable|structures/iber/wall_tower"),
		"gate": readyWallElement("uncapturable|structures/iber/wall_gate"),
		"overlap": 0.05
	};
	for (let radius of [scaleByMapSize(13, 20), scaleByMapSize(20, 30)])
	{
		const walls = placeCircularWall(
			northFortCenter, radius, ["tower", "medium", "tower", "gate"],
			"north_fort", 0, Math.PI / 4, 2 * Math.PI, true, 0, 0).filter(Boolean);
		createArea(new EntitiesObstructionPlacer(walls, 0, Infinity), new TileClassPainter(clWall));
	}
	for (let i = 0; i < 8; ++i)
	{
		const angle = i * 2 * Math.PI / 8;
		const position = Vector2D.add(
			northFortCenter, new Vector2D(scaleByMapSize(8, 14), 0).rotate(-angle));
		g_Map.placeEntityPassable(i % 2 ? "structures/iber/fortress" : "structures/iber/defense_tower", 0, position, -angle);
		g_Map.placeEntityPassable(i % 2 ? "units/rome/siege_onager_unpacked" : "units/rome/siege_ballista_unpacked", 0,
			Vector2D.add(northFortCenter, new Vector2D(scaleByMapSize(16, 24), 0).rotate(-angle)), -angle);
	}

	// Additional military buildings south of the remaining wall rings provide
	// independent spawn points for phase two without crowding the fortress core.
	const northSpawnTemplates = [
		"structures/iber/barracks", "structures/iber/stable", "structures/iber/arsenal",
		"structures/iber/barracks", "structures/iber/stable", "structures/iber/fortress",
		"structures/iber/barracks"
	];
	for (let i = 0; i < northSpawnTemplates.length; ++i)
	{
		const angle = (i + 1) * Math.PI / (northSpawnTemplates.length + 1);
		const position = Vector2D.add(
			northFortCenter, new Vector2D(scaleByMapSize(25, 35), 0).rotate(-angle));
		g_Map.placeEntityPassable(northSpawnTemplates[i], 0, position, -angle);
	}

	// Forest generation must never occupy the fortress or its immediate
	// expansion belt. Forests remain possible between the northern mountain bars.
	createArea(
		new DiskPlacer(scaleByMapSize(32, 46), northFortCenter),
		new TileClassPainter(clCity));

	// Guard posts make the winding route dangerous without launching northern
	// armies before phase two.
	const guardPosts = [
		new Vector2D(fractionToTiles(0.16), fractionToTiles(0.16)),
		new Vector2D(-fractionToTiles(0.17), fractionToTiles(0.24)),
		new Vector2D(fractionToTiles(0.16), fractionToTiles(0.32))
	];
	for (let offset of guardPosts)
	{
		const position = Vector2D.add(mapCenter, offset);
		g_Map.placeEntityPassable("structures/iber/fortress", 0, position, 0);
		for (let i = 0; i < 4; ++i)
		{
			const angle = i * Math.PI / 2;
			g_Map.placeEntityPassable("structures/iber/defense_tower", 0,
				Vector2D.add(position, new Vector2D(scaleByMapSize(7, 11), 0).rotate(-angle)), -angle);
		}
	}

	// Dense static settlements cover every depth of the northern campaign.
	// Rows deliberately lie between the mountain lines at 0.19 and 0.28.
	const northernBuildingTemplates = [
		"structures/iber/house", "structures/iber/barracks", "structures/iber/house",
		"structures/iber/stable", "structures/iber/defense_tower", "structures/iber/arsenal",
		"structures/iber/temple", "structures/iber/fortress"
	];
	let northernBuildingIndex = 0;
	for (let y of [0.04, 0.075, 0.11, 0.145, 0.225, 0.25,
		0.315, 0.35, 0.385, 0.42, 0.45])
	{
		const halfWidth = Math.sqrt(0.47 * 0.47 - y * y);
		const spacing = 0.045;
		const rowOffset = northernBuildingIndex % 2 ? spacing / 2 : 0;
		for (let x = -halfWidth + spacing + rowOffset; x < halfWidth - spacing; x += spacing)
		{
			// Leave a generous circular buffer around the central city. This also
			// keeps northern buildings out of its patrol/spawn classification.
			if (x * x + y * y < 0.165 * 0.165)
				continue;
			const position = Vector2D.add(
				mapCenter, new Vector2D(fractionToTiles(x), fractionToTiles(y)));
			g_Map.placeEntityPassable(
				northernBuildingTemplates[northernBuildingIndex % northernBuildingTemplates.length],
				0, position, northernBuildingIndex * Math.PI / 7);

			// Interleave Roman bolt shooters and catapults throughout the static
			// northern defense network.
			if (northernBuildingIndex % 3 == 0)
				g_Map.placeEntityPassable(
					"units/rome/siege_ballista_unpacked",
					0, Vector2D.add(position, new Vector2D(scaleByMapSize(5, 8), 0)), 0);
			if (northernBuildingIndex % 8 == 4)
				g_Map.placeEntityPassable(
					"units/rome/siege_onager_unpacked", 0,
					Vector2D.add(position, new Vector2D(-scaleByMapSize(5, 8), 0)), Math.PI);

			createArea(
				new DiskPlacer(scaleByMapSize(6, 10), position),
				new TileClassPainter(clCity));
			++northernBuildingIndex;
		}
	}

	yield 45;
	createBumps(avoidClasses(clPlayer, 12, clMountain, 2, clWater, 2, clRoad, 2, clCity, 2, clWall, 2));
	const [forestTrees, stragglerTrees] = getTreeCounts(...rBiomeTreeCount(2.2));
	createDefaultForests(
		[tNorthMain, tNorthForestFloor, tNorthForestFloor,
			tNorthForestFloor + TERRAIN_SEPARATOR + oNorthTree,
			tNorthForestFloor + TERRAIN_SEPARATOR + oNorthTree],
		[
			avoidClasses(clPlayer, 18, clMountain, 2, clWater, 3, clRoad, 3, clCity, 3, clWall, 3, clForest, 12),
			stayClasses(clNorth, 0)
		],
		clForest, Math.round(forestTrees * 0.55));
	createDefaultForests(
		[tMain, tForestFloor1, tForestFloor2,
			tForestFloor1 + TERRAIN_SEPARATOR + oTree1,
			tForestFloor2 + TERRAIN_SEPARATOR + oTree2],
		[
			avoidClasses(clPlayer, 18, clMountain, 2, clWater, 3, clRoad, 3, clCity, 3, clWall, 3, clForest, 12),
			stayClasses(clSouth, 0)
		],
		clForest, Math.round(forestTrees * 0.45));
	createLayeredPatches(
		[scaleByMapSize(3, 6), scaleByMapSize(5, 10), scaleByMapSize(8, 18)],
		[tNorthMain, tNorthDirt], [2],
		[
			avoidClasses(clPlayer, 10, clMountain, 1, clWater, 2, clRoad, 1, clCity, 2, clWall, 2, clForest, 1, clDirt, 5),
			stayClasses(clNorth, 0)
		], scaleByMapSize(8, 23), clDirt);
	createLayeredPatches(
		[scaleByMapSize(3, 6), scaleByMapSize(5, 10), scaleByMapSize(8, 18)],
		[tMain, tDirt], [2],
		[
			avoidClasses(clPlayer, 10, clMountain, 1, clWater, 2, clRoad, 1, clCity, 2, clWall, 2, clForest, 1, clDirt, 5),
			stayClasses(clSouth, 0)
		], scaleByMapSize(8, 22), clDirt);

	for (let i = 0; i < 2; ++i)
	{
		createBalancedMetalMines(oMetalSmall, oMetalLarge, clMetal,
			avoidClasses(clPlayer, 20, clMountain, 2, clWater, 3, clRoad, 3, clCity, 4, clWall, 4, clForest, 1));
		createBalancedStoneMines(oStoneSmall, oStoneLarge, clRock,
			avoidClasses(clPlayer, 20, clMountain, 2, clWater, 3, clRoad, 3, clCity, 4, clWall, 4, clForest, 1, clMetal, 10));
	}
	createFood(
		[
			[new SimpleObject(oNorthMainHuntableAnimal, 5, 7, 0, 4)],
			[new SimpleObject(oNorthSecondaryHuntableAnimal, 2, 3, 0, 2)]
		],
		[9 * numPlayers, 9 * numPlayers],
		[
			avoidClasses(clPlayer, 16, clMountain, 2, clWater, 2, clRoad, 2, clCity, 3, clWall, 3, clForest, 1, clMetal, 4, clRock, 4, clFood, 18),
			stayClasses(clNorth, 0)
		],
		clFood);
	createFood(
		[
			[new SimpleObject(oMainHuntableAnimal, 5, 7, 0, 4)],
			[new SimpleObject(oSecondaryHuntableAnimal, 2, 3, 0, 2)]
		],
		[9 * numPlayers, 9 * numPlayers],
		[
			avoidClasses(clPlayer, 16, clMountain, 2, clWater, 2, clRoad, 2, clCity, 3, clWall, 3, clForest, 1, clMetal, 4, clRock, 4, clFood, 18),
			stayClasses(clSouth, 0)
		],
		clFood);
	createStragglerTrees(
		[oNorthTree],
		[
			avoidClasses(clPlayer, 10, clMountain, 1, clWater, 2, clRoad, 2, clCity, 2, clWall, 2, clForest, 7, clMetal, 5, clRock, 5, clFood, 2),
			stayClasses(clNorth, 0)
		], clForest, Math.round(stragglerTrees * 0.55));
	createStragglerTrees(
		[oTree1, oTree2, oTree4],
		[
			avoidClasses(clPlayer, 10, clMountain, 1, clWater, 2, clRoad, 2, clCity, 2, clWall, 2, clForest, 7, clMetal, 5, clRock, 5, clFood, 2),
			stayClasses(clSouth, 0)
		], clForest, Math.round(stragglerTrees * 0.45));

	yield 85;
	placePlayersNomad(
		clPlayer,
		[
			stayClasses(clSouth, 4),
			avoidClasses(clCity, 10, clWall, 12, clMountain, 4, clWater, 4, clForest, 1, clMetal, 4, clRock, 4, clFood, 2)
		]);

	setWaterHeight(SEA_LEVEL);
	setWaterTint(0.16, 0.29, 0.35);
	setWaterColor(0.13, 0.18, 0.26);
	setWaterWaviness(3);
	setWaterMurkiness(0.75);
	setWaterType("lake");
	setSkySet("cirrus");
	setFogFactor(0.18);
	setFogThickness(0.14);
	setPPEffect("hdr");
	setPPContrast(0.58);
	setPPSaturation(0.52);
	setPPBloom(0.12);

	return g_Map;
}
