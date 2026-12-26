package com.qingcheng.physics.ui.navigation

import android.net.Uri
import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.AutoStories
import androidx.compose.material.icons.outlined.EditNote
import androidx.compose.material.icons.outlined.Home
import androidx.compose.material.icons.outlined.Person
import androidx.compose.material.icons.outlined.Science
import androidx.compose.material.icons.rounded.AutoStories
import androidx.compose.material.icons.rounded.EditNote
import androidx.compose.material.icons.rounded.Home
import androidx.compose.material.icons.rounded.Person
import androidx.compose.material.icons.rounded.Science
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.navigation.NavType
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.currentBackStackEntryAsState
import androidx.navigation.compose.rememberNavController
import androidx.navigation.navArgument
import com.qingcheng.physics.core.designsystem.LocalPaperColors
import com.qingcheng.physics.core.diagnostics.CrashReporter
import com.qingcheng.physics.ui.AppViewModel
import com.qingcheng.physics.ui.components.AnimatedOrbitalCrest
import com.qingcheng.physics.ui.components.AtmosphericCanvasBackground
import com.qingcheng.physics.ui.components.OnboardingDialog
import com.qingcheng.physics.ui.screens.*
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.map

object Routes {
    const val HOME = "home"
    const val KNOWLEDGE = "knowledge"
    const val PRACTICE = "practice"
    const val LABS = "labs"
    const val PROFILE = "profile"
    const val SESSION = "session"
    const val FLASHCARDS = "flashcards"
    const val CAMERA_SCAN = "camera_scan"
    const val FORMULA_WALL = "formula_wall"
    const val EXPERIMENTS = "experiments"

    fun kpDetail(kpId: String) = "kp/$kpId"
    fun stage(mode: String, qid: String = "") = "stage/$mode?qid=${Uri.encode(qid)}"
    fun aiTutor(mode: String = "chat", qid: String = "") = "ai/$mode?qid=${Uri.encode(qid)}"
}

@Composable
fun PhysicsNavHost(vm: AppViewModel) {
    val p = LocalPaperColors.current
    val state by vm.uiState.collectAsStateWithLifecycle()
    val sessionActive by remember {
        vm.sessionState.map { it.active }.distinctUntilChanged()
    }.collectAsStateWithLifecycle(initialValue = false)

    val navController = rememberNavController()
    val snackbarHostState = remember { SnackbarHostState() }

    LaunchedEffect(Unit) {
        vm.toastEvents.collect { msg ->
            snackbarHostState.showSnackbar(msg)
        }
    }

    LaunchedEffect(sessionActive) {
        if (sessionActive) {
            val curRoute = navController.currentDestination?.route
            if (curRoute != Routes.SESSION) {
                navController.navigate(Routes.SESSION) { launchSingleTop = true }
            }
        }
    }

    if (!state.ready) {
        Box(
            modifier = Modifier.fillMaxSize(),
            contentAlignment = Alignment.Center
        ) {
            AtmosphericCanvasBackground()
            Column(
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.spacedBy(12.dp)
            ) {
                AnimatedOrbitalCrest(size = 64.dp)
                Text(
                    "物理工作台",
                    style = MaterialTheme.typography.headlineMedium,
                    color = p.inkPrimary,
                    fontWeight = FontWeight.Bold
                )
                Text(
                    "正在装配离线物理引擎…",
                    style = MaterialTheme.typography.bodySmall,
                    color = p.inkMuted
                )
            }
        }
        return
    }

    val backStack by navController.currentBackStackEntryAsState()
    val currentRoute = backStack?.destination?.route
    LaunchedEffect(currentRoute) {
        if (!currentRoute.isNullOrBlank()) {
            CrashReporter.recordBreadcrumb("Nav", currentRoute)
        }
    }
    val topTabs = remember { setOf(Routes.HOME, Routes.KNOWLEDGE, Routes.PRACTICE, Routes.LABS, Routes.PROFILE) }
    val showBottomBar = currentRoute in topTabs

    Box(modifier = Modifier.fillMaxSize().background(p.paper)) {
        Scaffold(
            containerColor = Color.Transparent,
            contentWindowInsets = WindowInsets(0, 0, 0, 0),
            snackbarHost = {
                Box(modifier = Modifier.padding(bottom = if (showBottomBar) 88.dp else 0.dp)) {
                    SnackbarHost(snackbarHostState)
                }
            }
        ) { innerPadding ->
            NavHost(
                navController = navController,
                startDestination = Routes.HOME,
                modifier = Modifier
                    .fillMaxSize()
                    .padding(innerPadding),
            enterTransition = {
                fadeIn(animationSpec = tween(150))
            },
            exitTransition = {
                fadeOut(animationSpec = tween(120))
            },
            popEnterTransition = {
                fadeIn(animationSpec = tween(140))
            },
            popExitTransition = {
                fadeOut(animationSpec = tween(120))
            }
        ) {
            composable(Routes.HOME) {
                HomeScreen(
                    vm = vm,
                    state = state,
                    onOpenDueReview = { vm.startDueReviewSession() },
                    onOpenDiagnostic = { vm.startDiagnosticSession() },
                    onOpenAdaptive = { vm.startAdaptiveSession(10) },
                    onOpenCameraScan = { navController.navigate(Routes.CAMERA_SCAN) },
                    onOpenAiTutor = { mode -> navController.navigate(Routes.aiTutor(mode)) },
                    onOpenKpDetail = { kpId -> navController.navigate(Routes.kpDetail(kpId)) },
                    onOpenFormulaWall = { navController.navigate(Routes.FORMULA_WALL) },
                    onOpenExperiments = { navController.navigate(Routes.EXPERIMENTS) },
                    onOpenSingleQuestion = { qid -> vm.startSingleQuestion(qid) },
                    onOpenPracticeTab = {
                        navController.navigate(Routes.PRACTICE) {
                            popUpTo(Routes.HOME) { saveState = true }
                            launchSingleTop = true
                            restoreState = true
                        }
                    }
                )
            }

            composable(Routes.KNOWLEDGE) {
                KnowledgeHubScreen(
                    vm = vm,
                    state = state,
                    initialSection = "books",
                    onOpenKpDetail = { kpId -> navController.navigate(Routes.kpDetail(kpId)) }
                )
            }

            composable(Routes.FORMULA_WALL) {
                KnowledgeHubScreen(
                    vm = vm,
                    state = state,
                    initialSection = "formulas",
                    onOpenKpDetail = { kpId -> navController.navigate(Routes.kpDetail(kpId)) }
                )
            }

            composable(Routes.EXPERIMENTS) {
                KnowledgeHubScreen(
                    vm = vm,
                    state = state,
                    initialSection = "experiments",
                    onOpenKpDetail = { kpId -> navController.navigate(Routes.kpDetail(kpId)) }
                )
            }

            composable(Routes.PRACTICE) {
                PracticeHubScreen(
                    vm = vm,
                    state = state,
                    onOpenFlashcards = { navController.navigate(Routes.FLASHCARDS) },
                    onOpenDueReview = { vm.startDueReviewSession() },
                    onOpenDiagnostic = { vm.startDiagnosticSession() },
                    onOpenMockExam = { vm.startMockExamSession() },
                    onOpenCameraScan = { navController.navigate(Routes.CAMERA_SCAN) },
                    onStartFilteredSet = { title, list -> vm.startSession(title, list) }
                )
            }

            composable(Routes.LABS) {
                LabsHubScreen(
                    vm = vm,
                    state = state,
                    onOpenStage = { mode, qid -> navController.navigate(Routes.stage(mode, qid)) }
                )
            }

            composable(Routes.PROFILE) {
                ProfileScreen(
                    vm = vm,
                    state = state,
                    onOpenKpDetail = { kpId -> navController.navigate(Routes.kpDetail(kpId)) },
                    onOpenAiTutor = { navController.navigate(Routes.aiTutor("chat")) },
                    onOpenLabs = { navController.navigate(Routes.LABS) }
                )
            }

            composable(Routes.SESSION) {
                SessionScreen(
                    vm = vm,
                    state = state,
                    onExit = { navController.popBackStack() },
                    onOpenStage = { mode, qid -> navController.navigate(Routes.stage(mode, qid)) },
                    onOpenKpDetail = { kpId -> navController.navigate(Routes.kpDetail(kpId)) },
                    onOpenAiQuestion = { qid -> navController.navigate(Routes.aiTutor("chat", qid)) }
                )
            }

            composable(Routes.FLASHCARDS) {
                FlashcardScreen(
                    vm = vm,
                    state = state,
                    onBack = { navController.popBackStack() },
                    onOpenQuestion = { q -> vm.startSingleQuestion(q.id) }
                )
            }

            composable(Routes.CAMERA_SCAN) {
                CameraScanScreen(
                    vm = vm,
                    state = state,
                    onBack = { navController.popBackStack() }
                )
            }

            composable(
                route = "kp/{kpId}",
                arguments = listOf(navArgument("kpId") { type = NavType.StringType })
            ) { entry ->
                val kpId = entry.arguments?.getString("kpId").orEmpty()
                KpDetailScreen(
                    kpId = kpId,
                    vm = vm,
                    state = state,
                    onBack = { navController.popBackStack() },
                    onOpenKpDetail = { nextKp -> navController.navigate(Routes.kpDetail(nextKp)) },
                    onStartPracticeQuestions = { title, list -> vm.startSession(title, list) }
                )
            }

            composable(
                route = "stage/{mode}?qid={qid}",
                arguments = listOf(
                    navArgument("mode") { type = NavType.StringType },
                    navArgument("qid") { type = NavType.StringType; defaultValue = "" }
                )
            ) { entry ->
                val mode = entry.arguments?.getString("mode").orEmpty()
                val qid = entry.arguments?.getString("qid").orEmpty()
                if (mode == "meter" && qid.isBlank()) {
                    NativeMeterLabScreen(
                        vm = vm,
                        onBack = { navController.popBackStack() },
                        onOpenWebLab = { navController.navigate(Routes.stage("meter_web", "")) }
                    )
                } else {
                    val actualMode = if (mode == "meter_web") "meter" else mode
                    StageHostScreen(
                        mode = actualMode,
                        qid = qid,
                        vm = vm,
                        state = state,
                        onBack = { navController.popBackStack() },
                        onOpenSingleQuestion = { q -> vm.startSingleQuestion(q) },
                        onStartCustomSet = { title, qs -> vm.startSession(title, qs) }
                    )
                }
            }

            composable(
                route = "ai/{mode}?qid={qid}",
                arguments = listOf(
                    navArgument("mode") { type = NavType.StringType },
                    navArgument("qid") { type = NavType.StringType; defaultValue = "" }
                )
            ) { entry ->
                val mode = entry.arguments?.getString("mode").orEmpty()
                val qid = entry.arguments?.getString("qid").orEmpty()
                AiTutorScreen(
                    initialMode = mode,
                    initialQid = qid,
                    vm = vm,
                    state = state,
                    onBack = { navController.popBackStack() }
                )
            }
        }
        }

        // Signature Floating Obsidian Glass Capsule Dock (top tabs only)
        if (showBottomBar) {
            Box(
                modifier = Modifier
                    .align(Alignment.BottomCenter)
                    .fillMaxWidth()
                    .background(
                        Brush.verticalGradient(
                            colors = listOf(Color.Transparent, p.paper.copy(alpha = 0.88f), p.paper)
                        )
                    )
                    .navigationBarsPadding()
                    .padding(horizontal = 16.dp, vertical = 10.dp),
                contentAlignment = Alignment.Center
            ) {
                Surface(
                    shape = RoundedCornerShape(28.dp),
                    color = if (p.isDark) Color(0xEB151D2E) else Color(0xF5111827),
                    tonalElevation = 0.dp,
                    shadowElevation = 12.dp,
                    border = androidx.compose.foundation.BorderStroke(
                        0.8.dp,
                        Color.White.copy(alpha = if (p.isDark) 0.14f else 0.10f)
                    )
                ) {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(62.dp)
                            .padding(horizontal = 8.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.SpaceAround
                    ) {
                        data class NavTab(val route: String, val label: String, val iconOff: ImageVector, val iconOn: ImageVector)
                        val items = remember {
                            listOf(
                                NavTab(Routes.HOME, "学习", Icons.Outlined.Home, Icons.Rounded.Home),
                                NavTab(Routes.KNOWLEDGE, "知识", Icons.Outlined.AutoStories, Icons.Rounded.AutoStories),
                                NavTab(Routes.PRACTICE, "刷题", Icons.Outlined.EditNote, Icons.Rounded.EditNote),
                                NavTab(Routes.LABS, "实验", Icons.Outlined.Science, Icons.Rounded.Science),
                                NavTab(Routes.PROFILE, "我", Icons.Outlined.Person, Icons.Rounded.Person)
                            )
                        }
                        items.forEach { tab ->
                            val selected = currentRoute == tab.route
                            val pillBg by animateColorAsState(
                                targetValue = if (selected) Color.White.copy(alpha = 0.16f) else Color.Transparent,
                                animationSpec = tween(180),
                                label = "dockPill"
                            )
                            val tint by animateColorAsState(
                                targetValue = if (selected) p.accentCyan else Color.White.copy(alpha = 0.56f),
                                animationSpec = tween(180),
                                label = "dockTint"
                            )
                            val txtTint by animateColorAsState(
                                targetValue = if (selected) Color.White else Color.White.copy(alpha = 0.56f),
                                animationSpec = tween(180),
                                label = "dockTxt"
                            )
                            Column(
                                modifier = Modifier
                                    .weight(1f)
                                    .clickable(
                                        interactionSource = remember { MutableInteractionSource() },
                                        indication = null
                                    ) {
                                        navController.navigate(tab.route) {
                                            popUpTo(Routes.HOME) { saveState = true }
                                            launchSingleTop = true
                                            restoreState = true
                                        }
                                    }
                                    .padding(vertical = 4.dp),
                                horizontalAlignment = Alignment.CenterHorizontally,
                                verticalArrangement = Arrangement.spacedBy(2.dp)
                            ) {
                                Box(
                                    modifier = Modifier
                                        .width(46.dp)
                                        .height(28.dp)
                                        .clip(RoundedCornerShape(999.dp))
                                        .background(pillBg),
                                    contentAlignment = Alignment.Center
                                ) {
                                    Icon(
                                        imageVector = if (selected) tab.iconOn else tab.iconOff,
                                        contentDescription = tab.label,
                                        tint = tint,
                                        modifier = Modifier.size(21.dp)
                                    )
                                }
                                Text(
                                    text = tab.label,
                                    style = MaterialTheme.typography.labelSmall,
                                    color = txtTint,
                                    fontWeight = if (selected) FontWeight.Bold else FontWeight.Medium,
                                    maxLines = 1,
                                    softWrap = false
                                )
                            }
                        }
                    }
                }
            }
        }
        if (!state.settings.onboardingDone) {
            OnboardingDialog(
                onDismissSkip = { vm.skipOnboarding() },
                onComplete = { stageId, books, startLightning ->
                    vm.completeOnboarding(stageId, books, startLightning)
                }
            )
        }
    }
}
