import type {
	AboutApp,
	Answer,
	AnswerReview,
	BlenderStatus,
	BlenderWork,
	BrowserCall,
	ChangeDesignComment,
	ChangeIssue,
	ChangeModelComment,
	CommentDesign,
	CommentModel,
	ContextUsage,
	CreateIssue,
	DesignComment,
	Designs,
	FastshStatus,
	FavoriteModel,
	Feedback,
	FeedbackKind,
	GitFacts,
	ImageCosts,
	ImageModels,
	Issue,
	MachineFacts,
	McpServer,
	MemoryDraft,
	MemoryKind,
	MemoryLink,
	MemoryState,
	Message,
	ModelComment,
	Models,
	ModelWay,
	MoveModels,
	OldFolder,
	Overview,
	PictureRef,
	PlaceDetails,
	PlaceVersion,
	Playtest,
	PlaytestRun,
	Preferences,
	Project,
	Provider,
	RewindPlan,
	RobloxGame,
	RojoAction,
	SaveModelGroup,
	SavePlan,
	SaveSchedule,
	SaveWorkflow,
	ScheduleRequest,
	Send,
	Settings,
	SignInEvent,
	Skill,
	SortModels,
	SoundCue,
	Sounds,
	StartThread,
	StudioAction,
	StudiosState,
	ThreadDetails,
	ThreadEvent,
	ToolGroup,
	UpdateEvent,
	Upload,
	Work,
	Workflows,
} from "./contract";
import type { Editor } from "./editor";

/** What the server can do. It's implemented in `apps/server`. */
export type Studio = {
	overview(signal: AbortSignal): AsyncIterable<Overview>;
	/** `newNotes`: how many notes Claude already has about a Project that is new to the app. */
	openProject(path: string): Promise<
		Project & {
			newNotes: number;
			/** The user removed it before. Its Threads and everything else are here again. */
			isBack: boolean;
			/** It's new here, and nobody chose yet how its 3D models are made. */
			asksModelWay: boolean;
			/** There's already something in its folder. */
			hasFiles: boolean;
		}
	>;
	/** Where new games go, if the user doesn't say. */
	projectsFolder(): string;
	/** Makes an empty folder for a new game, and opens it. */
	createProject(input: {
		name: string;
		folder?: string;
	}): ReturnType<Studio["openProject"]>;
	/** Where a new game would go, and whether something is there already. */
	projectSpot(input: {
		name: string;
		folder?: string;
	}): Promise<{ path: string; isTaken: boolean }>;
	/** What an earlier folder of a game has that's worth taking along. */
	lookAtFolder(path: string): Promise<OldFolder>;
	aboutApp(): Promise<AboutApp>;
	/** Looks again whether each Provider is installed and signed in. */
	checkProviders(): Promise<void>;
	/** Asks the Providers how much of each plan is used, unless that was a moment ago. */
	refreshUsage(): Promise<void>;
	setProjectPicture(input: { id: string; image: Upload | null }): Promise<void>;
	/** Stops its agents, and takes it out of the app. Nothing is deleted. */
	removeProject(id: string): Promise<void>;
	watchThread(id: string, signal: AbortSignal): AsyncIterable<ThreadEvent>;
	startThread(input: StartThread): Promise<{ id: string }>;
	send(input: Send): Promise<void>;
	/** Takes back the Queued Message, or sends it right away. */
	unqueue(id: string, send: boolean): Promise<void>;
	/** Takes a message back that the agent hasn't read, or answers with null when it just did. */
	withdraw(id: string, itemId: string): Promise<Message | null>;
	/** Where a picture is on this PC. */
	picturePath(picture: PictureRef): Promise<string>;
	/** Puts a copy into the Downloads folder, and says where it is. */
	savePicture(picture: PictureRef & { name: string }): Promise<string>;
	/** Stops every agent where it is, before the app is updated. Says how many there were. */
	pauseAll(): Promise<number>;
	/** They go on, because the app wasn't updated. */
	goOn(): Promise<void>;
	/** The user doesn't want the goal of a Thread anymore. */
	endGoal(id: string): Promise<void>;
	/** Has the agent read a message right away. Says whether it still waited. */
	hurry(id: string, itemId: string): Promise<boolean>;
	/** A new Thread that knows everything up to the end of this turn. */
	fork(id: string, itemId: string): Promise<{ id: string }>;
	rewindPlan(id: string, itemId: string): Promise<RewindPlan>;
	/** Goes back to before a message, and answers with it. */
	rewind(id: string, itemId: string, undoFiles: boolean): Promise<Message>;
	/** What fills the agent's context. `null` before the first answer. */
	context(id: string): Promise<ContextUsage | null>;
	threadDetails(id: string): Promise<ThreadDetails>;
	/** What isn't committed in the Project's folder. Null without Git. */
	gitFacts(projectId: string): Promise<GitFacts | null>;
	machineFacts(projectId: string): Promise<MachineFacts>;
	/** What its agent can use. Some Providers take a while to find out. */
	threadTools(id: string): Promise<ToolGroup[]>;
	stop(id: string): Promise<void>;
	stopJob(id: string, jobId: string): Promise<void>;
	/** Something an agent does by itself, later or again and again. */
	saveSchedule(input: SaveSchedule): Promise<{ id: string }>;
	/** Turned on again, it counts from now. */
	switchSchedule(id: string, isOn: boolean): Promise<void>;
	/** Its Threads stay. */
	deleteSchedule(id: string): Promise<void>;
	runSchedule(id: string): Promise<void>;
	/** The address requests go to changes, and the old one stops working. */
	renewRequestAddress(id: string): Promise<void>;
	/** The last requests that came in, the newest first. */
	scheduleRequests(id: string): ScheduleRequest[];
	/** Summarizes the older messages, so there's room for more. */
	shorten(id: string): Promise<void>;
	answer(id: string, approvalId: string, answer: Answer): Promise<void>;
	/** Whether its agents go on without the user. */
	setAlone(id: string, on: boolean): void;
	/** Answers the questions of an agent. */
	reply(id: string, approvalId: string, answers: string[]): Promise<void>;
	settle(id: string, settled: boolean): Promise<void>;
	seen(id: string): Promise<void>;
	rename(id: string, title: string): Promise<void>;
	/** Shows it like a Thread that finished while the user was away. */
	unsee(id: string): Promise<void>;
	/** The agent starts again with the next message, with the MCP servers and skills there are then. */
	reloadThread(id: string): Promise<void>;
	/** What was said, as Markdown. */
	transcript(id: string): Promise<string>;
	/** With everything its agent started. It can't be undone. */
	deleteThread(id: string): Promise<void>;
	/** Finds a new name that fits the conversation. */
	retitle(id: string): Promise<void>;
	configure(id: string, preferences: Partial<Preferences>): Promise<void>;
	changeSettings(settings: Partial<Settings>): Promise<void>;
	/** What the user can tag in a message. */
	skills(projectId: string, provider: Provider): Promise<Skill[]>;
	/** The user's MCP servers, also those that are turned off. */
	servers(projectId: string, provider: Provider): Promise<McpServer[]>;
	/** Signs in to an MCP server, or to another account of it. Stops when nobody listens anymore. */
	signInServer(
		input: { projectId: string; provider: Provider; name: string },
		signal: AbortSignal,
	): AsyncIterable<SignInEvent>;
	/** The Project’s Sounds, and what's being made. */
	sounds(projectId: string): Promise<Sounds>;
	/** An empty key removes it. */
	setElevenLabsKey(key: string): Promise<void>;
	refreshElevenLabs(): Promise<void>;
	/** The agent that asked hears about it once all Sounds it showed together are decided. */
	chooseSound(
		projectId: string,
		sound: string,
		variant: string | null,
	): Promise<void>;
	/** None of them fits, or something else the agent should know. */
	answerSounds(projectId: string, ask: string, text: string): Promise<void>;
	deleteSound(projectId: string, sound: string): Promise<void>;
	changeCue(input: {
		id: string;
		model: string;
		cue: string;
		change: Partial<Pick<SoundCue, "at" | "volume" | "rate">> | null;
	}): Promise<void>;
	/** What can make pictures, with prices. */
	imageModels(): Promise<ImageModels>;
	/** What pictures cost so far. */
	imageCosts(): Promise<ImageCosts>;
	/** An empty key removes it. */
	setOpenRouterKey(key: string): Promise<void>;
	setGoogleKey(key: string): Promise<void>;
	setGoogleLimit(limit: number): Promise<void>;
	resetGoogleSpend(): Promise<void>;
	/** What could be better about the app. It only leaves this PC as a file. */
	feedback(): Promise<Feedback>;
	writeFeedback(kind: FeedbackKind, text: string): Promise<void>;
	removeFeedback(id?: string): Promise<void>;
	/** Gives back where the file is. */
	exportFeedback(): Promise<{ path: string }>;
	fastshStatus(): Promise<FastshStatus>;
	/** Gives it to the agents of a Provider, or takes it away. */
	useFastsh(provider: Provider, isOn: boolean): Promise<void>;
	/** Installs or updates it, and says what happens meanwhile. */
	installFastsh(signal: AbortSignal): AsyncIterable<UpdateEvent>;
	/** Looks through the Project's files for its Roblox places again. */
	findPlaces(projectId: string): Promise<void>;
	/** The user's own games and their groups', from Roblox. */
	games(): Promise<RobloxGame[]>;
	addPlaces(input: {
		projectId: string;
		universeId?: number;
		file?: string;
	}): Promise<void>;
	forgetPlace(id: string): Promise<void>;
	openPlace(id: string): Promise<void>;
	placeDetails(id: string): Promise<PlaceDetails>;
	/** Players get what's in Studio now. Answers with the new version, or null when nobody could check it. */
	publishPlace(id: string): Promise<PlaceVersion | null>;
	/** The Project's plans and issues. */
	work(projectId: string): Promise<Work>;
	issue(id: string): Promise<Issue>;
	savePlan(input: SavePlan): Promise<{ id: string }>;
	/** Its issues stay, without a plan. */
	deletePlan(id: string): Promise<void>;
	createIssue(input: CreateIssue): Promise<{ id: string }>;
	changeIssue(input: ChangeIssue): Promise<void>;
	deleteIssue(id: string): Promise<void>;
	/** The Project’s Designs and its kit. */
	designs(projectId: string): Promise<Designs>;
	designComments(projectId: string, design: string): Promise<DesignComment[]>;
	/** `null` takes the decision back. */
	chooseVariant(
		projectId: string,
		design: string,
		variant: string | null,
	): Promise<void>;
	commentDesign(input: CommentDesign): Promise<void>;
	changeDesignComment(input: ChangeDesignComment): Promise<void>;
	removeDesignComment(
		projectId: string,
		design: string,
		commentId: string,
	): Promise<void>;
	/** Its files are gone, with every variant. */
	deleteDesign(projectId: string, design: string): Promise<void>;
	/** Takes over the kit of another Project. */
	importKit(projectId: string, from: string): Promise<void>;
	saveKitRules(projectId: string, rules: string): Promise<void>;
	/** The Project’s 3D models. */
	models(projectId: string): Promise<Models>;
	modelComments(projectId: string, model: string): Promise<ModelComment[]>;
	/** `null` takes the decision back. */
	chooseModel(
		projectId: string,
		model: string,
		variant: string | null,
	): Promise<void>;
	commentModel(input: CommentModel): Promise<{ id: string }>;
	changeModelComment(input: ChangeModelComment): Promise<void>;
	removeModelComment(
		projectId: string,
		model: string,
		commentId: string,
	): Promise<void>;
	/** Sends what the user thinks to the agent, and answers with its Thread. */
	answerReview(input: AnswerReview): Promise<{ threadId: string }>;
	/** No 3D model waits for the user anymore, and no agent hears about it. Says how many there were. */
	putReviewsAside(projectId: string): Promise<number>;
	/** Its files are gone, with every variant. The Blender files stay. */
	deleteModel(projectId: string, model: string): Promise<void>;
	/** Answers with the group’s id. */
	saveModelGroup(input: SaveModelGroup): Promise<{ id: string }>;
	/** What was in it moves to where it was. */
	deleteModelGroup(projectId: string, group: string): Promise<void>;
	moveModels(input: MoveModels): Promise<void>;
	/** Keeps the order the user put them in. */
	sortModels(input: SortModels): Promise<void>;
	favoriteModel(input: FavoriteModel): Promise<void>;
	/** Somebody looks at this model in a list, so its small picture is drawn next. It doesn't wait for it. */
	drawModelThumb(projectId: string, model: string): void;
	/** How new models are made. With `learn`, an agent writes down how it was done until now, and its Thread is given back. */
	chooseModelWay(
		projectId: string,
		way: ModelWay,
		learn: boolean,
	): Promise<{ threadId: string | null }>;
	/** Looks for Blender and what connects agents with it. */
	blenderStatus(): Promise<BlenderStatus>;
	/** Installs or updates rust-blender-mcp, and says what happens meanwhile. */
	installBlenderMcp(signal: AbortSignal): AsyncIterable<UpdateEvent>;
	/** What Blender does right now, and what it takes from this PC. */
	blenderWork(): BlenderWork;
	workflows(projectId: string): Promise<Workflows>;
	saveWorkflow(input: SaveWorkflow): Promise<{ id: string }>;
	deleteWorkflow(projectId: string, workflow: string): Promise<void>;
	/** The agent goes on without its steps. */
	stopWorkflow(runId: string): Promise<void>;
	/** What agents playtest right now, step by step. */
	playtestRuns(): PlaytestRun[];
	playtest(id: string): Promise<Playtest>;
	addComment(input: {
		id: string;
		at: number;
		text: string;
		image?: Upload;
	}): Promise<void>;
	/** The window of the game that's being played is gone. */
	playtestGone(id: string): Promise<void>;
	editComment(id: string, commentId: string, text: string): Promise<void>;
	removeComment(id: string, commentId: string): Promise<void>;
	renamePlaytest(id: string, title: string): Promise<void>;
	deletePlaytest(id: string): Promise<void>;
	watchStudios(signal: AbortSignal): AsyncIterable<StudiosState>;
	changeStudio(id: string, action: StudioAction): Promise<void>;
	changeRojo(id: string, action: RojoAction): Promise<void>;
	/** The app closes: agents in Studio stop, and every Studio the app opened closes. Nothing closes if saving fails. */
	leaveStudios(save: boolean): Promise<void>;
	/** Runs Roblox's installer. Answers when the new Studio is there. */
	updateStudio(): Promise<void>;
	/** Runs a command that updates Rojo or its plugin, and passes on what it says. */
	runUpdate(
		projectId: string,
		what: "rojo" | "rojo-plugin",
		signal: AbortSignal,
	): AsyncIterable<UpdateEvent>;
	watchMemory(
		projectId: string,
		signal: AbortSignal,
	): AsyncIterable<MemoryState>;
	/** Downloads the engine. */
	setUpMemory(): Promise<void>;
	/** Starts a Thread that goes through Claude's own notes. */
	syncMemory(
		projectId: string,
		bestPractices: boolean,
	): Promise<{ threadId: string }>;
	memoryDraft(projectId: string): Promise<MemoryDraft>;
	/** Saves the suggestions, except the ones in `without`. Notes in `restored` are kept word for word. */
	acceptMemories(input: {
		id: string;
		without: string[];
		restored: string[];
	}): Promise<void>;
	discardMemories(projectId: string): Promise<void>;
	searchMemory(
		projectId: string,
		query: string,
	): Promise<{ path: string; title: string; snippet: string }[]>;
	/** Which memories are about the same things. */
	memoryLinks(projectId: string): Promise<MemoryLink[]>;
	readMemory(
		projectId: string,
		path: string,
	): Promise<{ path: string; title: string; kind: MemoryKind; text: string }>;
	saveMemory(input: {
		id: string;
		path?: string;
		title: string;
		kind: MemoryKind;
		text: string;
	}): Promise<void>;
	/** An agent changes the text the way the user asks. Nothing is saved. */
	rewriteMemory(
		input: {
			id: string;
			title: string;
			kind: MemoryKind;
			text: string;
			wish: string;
		},
		signal?: AbortSignal,
	): Promise<{ title: string; kind: MemoryKind; text: string }>;
	forgetMemory(projectId: string, path: string): Promise<void>;
	/** What agents want from the browser beside their Thread. The app's window does it, and answers. */
	watchBrowser(signal: AbortSignal): AsyncIterable<BrowserCall>;
	answerBrowser(input: { id: string; result?: string; error?: string }): void;
	/** An empty key removes it. */
	setRobloxKey(key: string): Promise<void>;
};

export type Context = { studio: Studio; editor: Editor };
