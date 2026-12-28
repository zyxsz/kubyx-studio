import { inputs } from "../contract";
import { editorInputs as editing } from "../editor";
import { publicProcedure, router } from "../index";

export const appRouter = router({
	overview: publicProcedure.subscription(({ ctx, signal }) =>
		ctx.studio.overview(signal ?? new AbortController().signal),
	),
	browser: router({
		watch: publicProcedure.subscription(({ ctx, signal }) =>
			ctx.studio.watchBrowser(signal ?? new AbortController().signal),
		),
		answer: publicProcedure
			.input(inputs.browserAnswer)
			.mutation(({ ctx, input }) => ctx.studio.answerBrowser(input)),
	}),
	project: router({
		open: publicProcedure
			.input(inputs.openProject)
			.mutation(({ ctx, input }) => ctx.studio.openProject(input.path)),
		home: publicProcedure.query(({ ctx }) => ctx.studio.projectsFolder()),
		spot: publicProcedure
			.input(inputs.createProject)
			.query(({ ctx, input }) => ctx.studio.projectSpot(input)),
		lookAt: publicProcedure
			.input(inputs.openProject)
			.query(({ ctx, input }) => ctx.studio.lookAtFolder(input.path)),
		create: publicProcedure
			.input(inputs.createProject)
			.mutation(({ ctx, input }) => ctx.studio.createProject(input)),
		setPicture: publicProcedure
			.input(inputs.projectPicture)
			.mutation(({ ctx, input }) => ctx.studio.setProjectPicture(input)),
		remove: publicProcedure
			.input(inputs.id)
			.mutation(({ ctx, input }) => ctx.studio.removeProject(input.id)),
		skills: publicProcedure
			.input(inputs.skills)
			.query(({ ctx, input }) =>
				ctx.studio.skills(input.projectId, input.provider),
			),
		servers: publicProcedure
			.input(inputs.skills)
			.query(({ ctx, input }) =>
				ctx.studio.servers(input.projectId, input.provider),
			),
		signIn: publicProcedure
			.input(inputs.signIn)
			.subscription(({ ctx, input, signal }) =>
				ctx.studio.signInServer(input, signal ?? new AbortController().signal),
			),
	}),
	image: router({
		models: publicProcedure.query(({ ctx }) => ctx.studio.imageModels()),
		costs: publicProcedure.query(({ ctx }) => ctx.studio.imageCosts()),
		key: publicProcedure
			.input(inputs.imageKey)
			.mutation(({ ctx, input }) => ctx.studio.setOpenRouterKey(input.key)),
		googleKey: publicProcedure
			.input(inputs.imageKey)
			.mutation(({ ctx, input }) => ctx.studio.setGoogleKey(input.key)),
		googleLimit: publicProcedure
			.input(inputs.googleLimit)
			.mutation(({ ctx, input }) => ctx.studio.setGoogleLimit(input.limit)),
		resetGoogleSpend: publicProcedure.mutation(({ ctx }) =>
			ctx.studio.resetGoogleSpend(),
		),
	}),
	sound: router({
		all: publicProcedure
			.input(inputs.id)
			.query(({ ctx, input }) => ctx.studio.sounds(input.id)),
		key: publicProcedure
			.input(inputs.imageKey)
			.mutation(({ ctx, input }) => ctx.studio.setElevenLabsKey(input.key)),
		/** Asks ElevenLabs again what's left. */
		refresh: publicProcedure.mutation(({ ctx }) =>
			ctx.studio.refreshElevenLabs(),
		),
		choose: publicProcedure
			.input(inputs.chooseSound)
			.mutation(({ ctx, input }) =>
				ctx.studio.chooseSound(input.id, input.sound, input.variant),
			),
		answer: publicProcedure
			.input(inputs.answerSounds)
			.mutation(({ ctx, input }) =>
				ctx.studio.answerSounds(input.id, input.ask, input.text),
			),
		delete: publicProcedure
			.input(inputs.sound)
			.mutation(({ ctx, input }) =>
				ctx.studio.deleteSound(input.id, input.sound),
			),
		changeCue: publicProcedure
			.input(inputs.changeCue)
			.mutation(({ ctx, input }) => ctx.studio.changeCue(input)),
	}),
	thread: router({
		watch: publicProcedure
			.input(inputs.id)
			.subscription(({ ctx, input, signal }) =>
				ctx.studio.watchThread(
					input.id,
					signal ?? new AbortController().signal,
				),
			),
		start: publicProcedure
			.input(inputs.startThread)
			.mutation(({ ctx, input }) => ctx.studio.startThread(input)),
		send: publicProcedure
			.input(inputs.send)
			.mutation(({ ctx, input }) => ctx.studio.send(input)),
		unqueue: publicProcedure
			.input(inputs.unqueue)
			.mutation(({ ctx, input }) => ctx.studio.unqueue(input.id, input.send)),
		withdraw: publicProcedure
			.input(inputs.item)
			.mutation(({ ctx, input }) =>
				ctx.studio.withdraw(input.id, input.itemId),
			),
		endGoal: publicProcedure
			.input(inputs.id)
			.mutation(({ ctx, input }) => ctx.studio.endGoal(input.id)),
		hurry: publicProcedure
			.input(inputs.item)
			.mutation(({ ctx, input }) => ctx.studio.hurry(input.id, input.itemId)),
		fork: publicProcedure
			.input(inputs.item)
			.mutation(({ ctx, input }) => ctx.studio.fork(input.id, input.itemId)),
		rewindPlan: publicProcedure
			.input(inputs.item)
			.query(({ ctx, input }) => ctx.studio.rewindPlan(input.id, input.itemId)),
		rewind: publicProcedure
			.input(inputs.rewind)
			.mutation(({ ctx, input }) =>
				ctx.studio.rewind(input.id, input.itemId, input.undoFiles),
			),
		context: publicProcedure
			.input(inputs.id)
			.query(({ ctx, input }) => ctx.studio.context(input.id)),
		details: publicProcedure
			.input(inputs.id)
			.query(({ ctx, input }) => ctx.studio.threadDetails(input.id)),
		tools: publicProcedure
			.input(inputs.id)
			.query(({ ctx, input }) => ctx.studio.threadTools(input.id)),
		stop: publicProcedure
			.input(inputs.id)
			.mutation(({ ctx, input }) => ctx.studio.stop(input.id)),
		stopJob: publicProcedure
			.input(inputs.job)
			.mutation(({ ctx, input }) => ctx.studio.stopJob(input.id, input.jobId)),
		shorten: publicProcedure
			.input(inputs.id)
			.mutation(({ ctx, input }) => ctx.studio.shorten(input.id)),
		answer: publicProcedure
			.input(inputs.answer)
			.mutation(({ ctx, input }) =>
				ctx.studio.answer(input.id, input.approvalId, input.answer),
			),
		alone: publicProcedure
			.input(inputs.alone)
			.mutation(({ ctx, input }) => ctx.studio.setAlone(input.id, input.on)),
		reply: publicProcedure
			.input(inputs.reply)
			.mutation(({ ctx, input }) =>
				ctx.studio.reply(input.id, input.approvalId, input.answers),
			),
		settle: publicProcedure
			.input(inputs.settle)
			.mutation(({ ctx, input }) => ctx.studio.settle(input.id, input.settled)),
		seen: publicProcedure
			.input(inputs.id)
			.mutation(({ ctx, input }) => ctx.studio.seen(input.id)),
		rename: publicProcedure
			.input(inputs.rename)
			.mutation(({ ctx, input }) => ctx.studio.rename(input.id, input.title)),
		unsee: publicProcedure
			.input(inputs.id)
			.mutation(({ ctx, input }) => ctx.studio.unsee(input.id)),
		reload: publicProcedure
			.input(inputs.id)
			.mutation(({ ctx, input }) => ctx.studio.reloadThread(input.id)),
		transcript: publicProcedure
			.input(inputs.id)
			.query(({ ctx, input }) => ctx.studio.transcript(input.id)),
		delete: publicProcedure
			.input(inputs.id)
			.mutation(({ ctx, input }) => ctx.studio.deleteThread(input.id)),
		retitle: publicProcedure
			.input(inputs.id)
			.mutation(({ ctx, input }) => ctx.studio.retitle(input.id)),
		configure: publicProcedure
			.input(inputs.configure)
			.mutation(({ ctx, input: { id, ...preferences } }) =>
				ctx.studio.configure(id, preferences),
			),
	}),
	work: router({
		all: publicProcedure
			.input(inputs.id)
			.query(({ ctx, input }) => ctx.studio.work(input.id)),
		issue: publicProcedure
			.input(inputs.id)
			.query(({ ctx, input }) => ctx.studio.issue(input.id)),
		savePlan: publicProcedure
			.input(inputs.savePlan)
			.mutation(({ ctx, input }) => ctx.studio.savePlan(input)),
		deletePlan: publicProcedure
			.input(inputs.id)
			.mutation(({ ctx, input }) => ctx.studio.deletePlan(input.id)),
		create: publicProcedure
			.input(inputs.createIssue)
			.mutation(({ ctx, input }) => ctx.studio.createIssue(input)),
		change: publicProcedure
			.input(inputs.changeIssue)
			.mutation(({ ctx, input }) => ctx.studio.changeIssue(input)),
		delete: publicProcedure
			.input(inputs.id)
			.mutation(({ ctx, input }) => ctx.studio.deleteIssue(input.id)),
	}),
	design: router({
		all: publicProcedure
			.input(inputs.id)
			.query(({ ctx, input }) => ctx.studio.designs(input.id)),
		comments: publicProcedure
			.input(inputs.design)
			.query(({ ctx, input }) =>
				ctx.studio.designComments(input.id, input.design),
			),
		choose: publicProcedure
			.input(inputs.chooseVariant)
			.mutation(({ ctx, input }) =>
				ctx.studio.chooseVariant(input.id, input.design, input.variant),
			),
		comment: publicProcedure
			.input(inputs.commentDesign)
			.mutation(({ ctx, input }) => ctx.studio.commentDesign(input)),
		changeComment: publicProcedure
			.input(inputs.changeDesignComment)
			.mutation(({ ctx, input }) => ctx.studio.changeDesignComment(input)),
		removeComment: publicProcedure
			.input(inputs.designComment)
			.mutation(({ ctx, input }) =>
				ctx.studio.removeDesignComment(input.id, input.design, input.commentId),
			),
		delete: publicProcedure
			.input(inputs.design)
			.mutation(({ ctx, input }) =>
				ctx.studio.deleteDesign(input.id, input.design),
			),
		importKit: publicProcedure
			.input(inputs.importKit)
			.mutation(({ ctx, input }) => ctx.studio.importKit(input.id, input.from)),
		saveRules: publicProcedure
			.input(inputs.saveRules)
			.mutation(({ ctx, input }) =>
				ctx.studio.saveKitRules(input.id, input.rules),
			),
	}),
	model: router({
		all: publicProcedure
			.input(inputs.id)
			.query(({ ctx, input }) => ctx.studio.models(input.id)),
		comments: publicProcedure
			.input(inputs.model)
			.query(({ ctx, input }) =>
				ctx.studio.modelComments(input.id, input.model),
			),
		choose: publicProcedure
			.input(inputs.chooseModel)
			.mutation(({ ctx, input }) =>
				ctx.studio.chooseModel(input.id, input.model, input.variant),
			),
		comment: publicProcedure
			.input(inputs.commentModel)
			.mutation(({ ctx, input }) => ctx.studio.commentModel(input)),
		changeComment: publicProcedure
			.input(inputs.changeModelComment)
			.mutation(({ ctx, input }) => ctx.studio.changeModelComment(input)),
		removeComment: publicProcedure
			.input(inputs.modelComment)
			.mutation(({ ctx, input }) =>
				ctx.studio.removeModelComment(input.id, input.model, input.commentId),
			),
		answer: publicProcedure
			.input(inputs.answerReview)
			.mutation(({ ctx, input }) => ctx.studio.answerReview(input)),
		putReviewsAside: publicProcedure
			.input(inputs.id)
			.mutation(({ ctx, input }) => ctx.studio.putReviewsAside(input.id)),
		delete: publicProcedure
			.input(inputs.model)
			.mutation(({ ctx, input }) =>
				ctx.studio.deleteModel(input.id, input.model),
			),
		saveGroup: publicProcedure
			.input(inputs.saveModelGroup)
			.mutation(({ ctx, input }) => ctx.studio.saveModelGroup(input)),
		deleteGroup: publicProcedure
			.input(inputs.modelGroup)
			.mutation(({ ctx, input }) =>
				ctx.studio.deleteModelGroup(input.id, input.group),
			),
		move: publicProcedure
			.input(inputs.moveModels)
			.mutation(({ ctx, input }) => ctx.studio.moveModels(input)),
		sort: publicProcedure
			.input(inputs.sortModels)
			.mutation(({ ctx, input }) => ctx.studio.sortModels(input)),
		favorite: publicProcedure
			.input(inputs.favoriteModel)
			.mutation(({ ctx, input }) => ctx.studio.favoriteModel(input)),
		thumb: publicProcedure
			.input(inputs.model)
			.mutation(({ ctx, input }) =>
				ctx.studio.drawModelThumb(input.id, input.model),
			),
		work: publicProcedure.query(({ ctx }) => ctx.studio.blenderWork()),
		way: publicProcedure
			.input(inputs.modelWay)
			.mutation(({ ctx, input }) =>
				ctx.studio.chooseModelWay(input.id, input.way, input.learn),
			),
	}),
	blender: router({
		status: publicProcedure.query(({ ctx }) => ctx.studio.blenderStatus()),
		install: publicProcedure.subscription(({ ctx, signal }) =>
			ctx.studio.installBlenderMcp(signal ?? new AbortController().signal),
		),
	}),
	workflow: router({
		all: publicProcedure
			.input(inputs.id)
			.query(({ ctx, input }) => ctx.studio.workflows(input.id)),
		save: publicProcedure
			.input(inputs.saveWorkflow)
			.mutation(({ ctx, input }) => ctx.studio.saveWorkflow(input)),
		delete: publicProcedure
			.input(inputs.workflow)
			.mutation(({ ctx, input }) =>
				ctx.studio.deleteWorkflow(input.id, input.workflow),
			),
		stop: publicProcedure
			.input(inputs.id)
			.mutation(({ ctx, input }) => ctx.studio.stopWorkflow(input.id)),
	}),
	playtest: router({
		runs: publicProcedure.query(({ ctx }) => ctx.studio.playtestRuns()),
		get: publicProcedure
			.input(inputs.id)
			.query(({ ctx, input }) => ctx.studio.playtest(input.id)),
		comment: publicProcedure
			.input(inputs.addComment)
			.mutation(({ ctx, input }) => ctx.studio.addComment(input)),
		gone: publicProcedure
			.input(inputs.id)
			.mutation(({ ctx, input }) => ctx.studio.playtestGone(input.id)),
		editComment: publicProcedure
			.input(inputs.editComment)
			.mutation(({ ctx, input }) =>
				ctx.studio.editComment(input.id, input.commentId, input.text),
			),
		removeComment: publicProcedure
			.input(inputs.comment)
			.mutation(({ ctx, input }) =>
				ctx.studio.removeComment(input.id, input.commentId),
			),
		rename: publicProcedure
			.input(inputs.rename)
			.mutation(({ ctx, input }) =>
				ctx.studio.renamePlaytest(input.id, input.title),
			),
		delete: publicProcedure
			.input(inputs.id)
			.mutation(({ ctx, input }) => ctx.studio.deletePlaytest(input.id)),
	}),
	place: router({
		find: publicProcedure
			.input(inputs.id)
			.mutation(({ ctx, input }) => ctx.studio.findPlaces(input.id)),
		games: publicProcedure.query(({ ctx }) => ctx.studio.games()),
		add: publicProcedure
			.input(inputs.addPlaces)
			.mutation(({ ctx, input }) => ctx.studio.addPlaces(input)),
		forget: publicProcedure
			.input(inputs.place)
			.mutation(({ ctx, input }) => ctx.studio.forgetPlace(input.id)),
		open: publicProcedure
			.input(inputs.place)
			.mutation(({ ctx, input }) => ctx.studio.openPlace(input.id)),
		details: publicProcedure
			.input(inputs.place)
			.query(({ ctx, input }) => ctx.studio.placeDetails(input.id)),
		publish: publicProcedure
			.input(inputs.place)
			.mutation(({ ctx, input }) => ctx.studio.publishPlace(input.id)),
	}),
	editor: router({
		files: publicProcedure
			.input(editing.project)
			.query(({ ctx, input }) => ctx.editor.files(input.id)),
		folder: publicProcedure
			.input(editing.file)
			.query(({ ctx, input }) => ctx.editor.folder(input.id, input.path)),
		read: publicProcedure
			.input(editing.file)
			.query(({ ctx, input }) => ctx.editor.read(input.id, input.path)),
		original: publicProcedure
			.input(editing.file)
			.query(({ ctx, input }) => ctx.editor.original(input.id, input.path)),
		write: publicProcedure
			.input(editing.write)
			.mutation(({ ctx, input }) =>
				ctx.editor.write(input.id, input.path, input.text, input.version),
			),
		create: publicProcedure
			.input(editing.create)
			.mutation(({ ctx, input }) => ctx.editor.create(input.id, input.path)),
		move: publicProcedure
			.input(editing.move)
			.mutation(({ ctx, input }) =>
				ctx.editor.move(input.id, input.from, input.to),
			),
		remove: publicProcedure
			.input(editing.file)
			.mutation(({ ctx, input }) => ctx.editor.remove(input.id, input.path)),
		search: publicProcedure
			.input(editing.search)
			.query(({ ctx, input }) => ctx.editor.search(input)),
		// What they send is too long for an address.
		format: publicProcedure
			.input(editing.code)
			.mutation(({ ctx, input }) =>
				ctx.editor.format(input.id, input.path, input.text),
			),
		lint: publicProcedure
			.input(editing.code)
			.mutation(({ ctx, input }) =>
				ctx.editor.lint(input.id, input.path, input.text),
			),
		tools: publicProcedure
			.input(editing.project)
			.query(({ ctx, input }) => ctx.editor.tools(input.id)),
		install: publicProcedure
			.input(editing.tool)
			.mutation(({ ctx, input }) => ctx.editor.install(input.id, input.tool)),
		settings: publicProcedure.query(({ ctx }) => ctx.editor.settings()),
		change: publicProcedure
			.input(editing.settings)
			.mutation(({ ctx, input }) => ctx.editor.change(input)),
		watch: publicProcedure
			.input(editing.project)
			.subscription(({ ctx, input, signal }) =>
				ctx.editor.watch(input.id, signal ?? new AbortController().signal),
			),
		history: publicProcedure
			.input(editing.history)
			.mutation(({ ctx, input }) => ctx.editor.history(input)),
		edits: publicProcedure
			.input(editing.project)
			.subscription(({ ctx, input, signal }) =>
				ctx.editor.edits(input.id, signal ?? new AbortController().signal),
			),
		output: publicProcedure
			.input(editing.project)
			.subscription(({ ctx, input, signal }) =>
				ctx.editor.output(input.id, signal ?? new AbortController().signal),
			),
		openInStudio: publicProcedure
			.input(editing.place)
			.mutation(({ ctx, input }) =>
				ctx.editor.openInStudio(input.id, input.path, input.line),
			),
		sourceOf: publicProcedure
			.input(editing.said)
			.query(({ ctx, input }) => ctx.editor.sourceOf(input.id, input.text)),
	}),
	roblox: router({
		studios: publicProcedure.subscription(({ ctx, signal }) =>
			ctx.studio.watchStudios(signal ?? new AbortController().signal),
		),
		change: publicProcedure
			.input(inputs.studio)
			.mutation(({ ctx, input }) =>
				ctx.studio.changeStudio(input.id, input.action),
			),
		rojo: publicProcedure
			.input(inputs.rojo)
			.mutation(({ ctx, input }) =>
				ctx.studio.changeRojo(input.id, input.action),
			),
		leave: publicProcedure
			.input(inputs.leave)
			.mutation(({ ctx, input }) => ctx.studio.leaveStudios(input.save)),
		pauseAll: publicProcedure.mutation(({ ctx }) => ctx.studio.pauseAll()),
		goOn: publicProcedure.mutation(({ ctx }) => ctx.studio.goOn()),
		update: publicProcedure.mutation(({ ctx }) => ctx.studio.updateStudio()),
		runUpdate: publicProcedure
			.input(inputs.runUpdate)
			.subscription(({ ctx, input, signal }) =>
				ctx.studio.runUpdate(
					input.id,
					input.what,
					signal ?? new AbortController().signal,
				),
			),
		key: publicProcedure
			.input(inputs.robloxKey)
			.mutation(({ ctx, input }) => ctx.studio.setRobloxKey(input.key)),
	}),
	memory: router({
		watch: publicProcedure
			.input(inputs.id)
			.subscription(({ ctx, input, signal }) =>
				ctx.studio.watchMemory(
					input.id,
					signal ?? new AbortController().signal,
				),
			),
		links: publicProcedure
			.input(inputs.id)
			.query(({ ctx, input }) => ctx.studio.memoryLinks(input.id)),
		setUp: publicProcedure.mutation(({ ctx }) => ctx.studio.setUpMemory()),
		sync: publicProcedure
			.input(inputs.syncMemory)
			.mutation(({ ctx, input }) =>
				ctx.studio.syncMemory(input.id, input.bestPractices),
			),
		draft: publicProcedure
			.input(inputs.id)
			.query(({ ctx, input }) => ctx.studio.memoryDraft(input.id)),
		accept: publicProcedure
			.input(inputs.acceptMemories)
			.mutation(({ ctx, input }) => ctx.studio.acceptMemories(input)),
		discard: publicProcedure
			.input(inputs.id)
			.mutation(({ ctx, input }) => ctx.studio.discardMemories(input.id)),
		search: publicProcedure
			.input(inputs.memorySearch)
			.query(({ ctx, input }) =>
				ctx.studio.searchMemory(input.id, input.query),
			),
		read: publicProcedure
			.input(inputs.memoryPage)
			.query(({ ctx, input }) => ctx.studio.readMemory(input.id, input.path)),
		save: publicProcedure
			.input(inputs.saveMemory)
			.mutation(({ ctx, input }) => ctx.studio.saveMemory(input)),
		rewrite: publicProcedure
			.input(inputs.rewriteMemory)
			.mutation(({ ctx, input, signal }) =>
				ctx.studio.rewriteMemory(input, signal),
			),
		forget: publicProcedure
			.input(inputs.memoryPage)
			.mutation(({ ctx, input }) =>
				ctx.studio.forgetMemory(input.id, input.path),
			),
	}),
	fastsh: router({
		status: publicProcedure.query(({ ctx }) => ctx.studio.fastshStatus()),
		use: publicProcedure
			.input(inputs.useFastsh)
			.mutation(({ ctx, input }) =>
				ctx.studio.useFastsh(input.provider, input.isOn),
			),
		install: publicProcedure.subscription(({ ctx, signal }) =>
			ctx.studio.installFastsh(signal ?? new AbortController().signal),
		),
	}),
	picture: router({
		path: publicProcedure
			.input(inputs.picture)
			.mutation(({ ctx, input }) => ctx.studio.picturePath(input)),
		save: publicProcedure
			.input(inputs.savePicture)
			.mutation(({ ctx, input }) => ctx.studio.savePicture(input)),
	}),
	feedback: router({
		list: publicProcedure.query(({ ctx }) => ctx.studio.feedback()),
		write: publicProcedure
			.input(inputs.feedback)
			.mutation(({ ctx, input }) =>
				ctx.studio.writeFeedback(input.kind, input.text),
			),
		remove: publicProcedure
			.input(inputs.removeFeedback)
			.mutation(({ ctx, input }) => ctx.studio.removeFeedback(input.id)),
		export: publicProcedure.mutation(({ ctx }) => ctx.studio.exportFeedback()),
	}),
	facts: router({
		git: publicProcedure
			.input(inputs.id)
			.query(({ ctx, input }) => ctx.studio.gitFacts(input.id)),
		machine: publicProcedure
			.input(inputs.id)
			.query(({ ctx, input }) => ctx.studio.machineFacts(input.id)),
	}),
	schedule: router({
		save: publicProcedure
			.input(inputs.saveSchedule)
			.mutation(({ ctx, input }) => ctx.studio.saveSchedule(input)),
		switch: publicProcedure
			.input(inputs.switchSchedule)
			.mutation(({ ctx, input }) =>
				ctx.studio.switchSchedule(input.id, input.isOn),
			),
		delete: publicProcedure
			.input(inputs.id)
			.mutation(({ ctx, input }) => ctx.studio.deleteSchedule(input.id)),
		run: publicProcedure
			.input(inputs.id)
			.mutation(({ ctx, input }) => ctx.studio.runSchedule(input.id)),
		renewAddress: publicProcedure
			.input(inputs.id)
			.mutation(({ ctx, input }) => ctx.studio.renewRequestAddress(input.id)),
		requests: publicProcedure
			.input(inputs.id)
			.query(({ ctx, input }) => ctx.studio.scheduleRequests(input.id)),
	}),
	settings: router({
		about: publicProcedure.query(({ ctx }) => ctx.studio.aboutApp()),
		checkProviders: publicProcedure.mutation(({ ctx }) =>
			ctx.studio.checkProviders(),
		),
		refreshUsage: publicProcedure.mutation(({ ctx }) =>
			ctx.studio.refreshUsage(),
		),
		change: publicProcedure
			.input(inputs.settings)
			.mutation(({ ctx, input }) => ctx.studio.changeSettings(input)),
	}),
});
export type AppRouter = typeof appRouter;
