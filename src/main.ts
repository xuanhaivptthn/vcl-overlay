import ZEngine from "@fukutotojido/z-engine";
import AutoPickHandler from "./handler/AutoPickHandler";
import AutoSwitchHandler from "./handler/AutoSwitchHandler";
import BeatmapHandler from "./handler/BeatmapHandler";
import ChatHandler from "./handler/ChatHandler";
import FormatHandler from "./handler/FormatHandler";
import GameStateHandler from "./handler/GameStateHandler";
import MappoolHandler from "./handler/MappoolHandler";
import ScoreHandler from "./handler/ScoreHandler";
import TeamHandler from "./handler/TeamHandler";
import Test from "./Test";

const engine = new ZEngine("ws://127.0.0.1:24050/ws");
const test = new Test(engine);

const beatmapHandler = new BeatmapHandler(engine, test);
const chatHandler = new ChatHandler(engine, test);
const teamHandler = new TeamHandler(engine, test);
const scoreHandler = new ScoreHandler(engine, test, beatmapHandler);
const gameStateHandler = new GameStateHandler(engine, test);
const formatHandler = new FormatHandler(engine, scoreHandler, beatmapHandler);
const mappoolHandler = new MappoolHandler(
	beatmapHandler,
	engine,
	formatHandler,
);
formatHandler.mappoolHandler = mappoolHandler;

const autoPickHandler = new AutoPickHandler(
	mappoolHandler,
	beatmapHandler,
	chatHandler,
	engine,
);
mappoolHandler.autoPickHandler = autoPickHandler;

const autoSwitchHandler = new AutoSwitchHandler(
	mappoolHandler,
	chatHandler,
	engine,
	test,
);
mappoolHandler.autoSwitchHandler = autoSwitchHandler;

test.assign({
	beatmapHandler,
	chatHandler,
	teamHandler,
	scoreHandler,
	gameStateHandler,
	formatHandler,
	autoSwitchHandler,
});
