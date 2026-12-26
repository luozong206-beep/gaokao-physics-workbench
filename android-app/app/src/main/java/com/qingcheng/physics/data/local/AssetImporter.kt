package com.qingcheng.physics.data.local

import android.content.Context
import com.qingcheng.physics.data.model.*
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json

class AssetRepository(
    private val context: Context,
    private val db: AppDatabase,
    private val prefs: UserPreferencesRepository
) {
    val json = Json {
        ignoreUnknownKeys = true
        isLenient = true
        coerceInputValues = true
    }

    private val seedMutex = Mutex()
    @Volatile var prereqMap: Map<String, List<String>> = emptyMap()
        private set
    @Volatile var causes: List<String> = emptyList()
        private set
    @Volatile var intervals: List<Int> = listOf(1, 3, 7, 15, 30)
        private set
    @Volatile var meta: MetaDto = MetaDto()
        private set
    @Volatile var flaws: List<FlawDto> = emptyList()
        private set

    private fun readAsset(assetPath: String): String =
        context.assets.open(assetPath).bufferedReader(Charsets.UTF_8).use { it.readText() }

    suspend fun ensureSeeded() = withContext(Dispatchers.IO) {
        seedMutex.withLock {
            // Always load compact static lookup maps into memory
            meta = runCatching { json.decodeFromString<MetaDto>(readAsset("db/meta.json")) }.getOrDefault(MetaDto())
            causes = runCatching { json.decodeFromString<List<String>>(readAsset("db/causes.json")) }.getOrDefault(emptyList())
            intervals = runCatching { json.decodeFromString<List<Int>>(readAsset("db/intervals.json")) }.getOrDefault(listOf(1, 3, 7, 15, 30))
            prereqMap = runCatching { json.decodeFromString<Map<String, List<String>>>(readAsset("db/prereq.json")) }.getOrDefault(emptyMap())
            flaws = runCatching { json.decodeFromString<List<FlawDto>>(readAsset("db/flaws.json")) }.getOrDefault(emptyList())

            val manifest = runCatching {
                json.decodeFromString<ManifestDto>(readAsset("db/manifest.json"))
            }.getOrDefault(ManifestDto())

            val savedStamp = prefs.getDbBundleStamp()
            val qCount = db.curriculumDao().questionCount()
            if (savedStamp == manifest.extractedAt && qCount >= manifest.counts.questionsTotal && qCount > 0) {
                return@withLock
            }

            val books = json.decodeFromString<List<BookDto>>(readAsset("db/books.json"))
            val questions = json.decodeFromString<List<QuestionRawDto>>(readAsset("db/questions.json"))
            val formulas = json.decodeFromString<List<FormulaDto>>(readAsset("db/formulas.json"))
            val experiments = json.decodeFromString<List<ExperimentDto>>(readAsset("db/experiments.json"))
            val handbooks = json.decodeFromString<List<HandbookDto>>(readAsset("db/handbooks.json"))

            val bookEntities = books.mapIndexed { idx, b ->
                BookEntity(
                    id = b.id,
                    sortOrder = idx,
                    shortTitle = b.short,
                    fullTitle = b.title,
                    accentHex = b.color,
                    unitsJson = json.encodeToString(b.u)
                )
            }

            val kpEntities = buildList {
                books.forEach { b ->
                    b.u.forEach { u ->
                        u.s.forEach { s ->
                            s.k.forEach { k ->
                                val txt = buildString {
                                    append(b.short).append(' ').append(u.t).append(' ').append(s.t).append(' ').append(k.t).append(' ')
                                    k.p.forEach { append(it).append(' ') }
                                    k.pf.forEach { (grp, items) ->
                                        append(grp).append(' ')
                                        items.forEach { append(it).append(' ') }
                                    }
                                }
                                add(
                                    KnowledgePointEntity(
                                        id = k.id,
                                        bookId = b.id,
                                        bookShort = b.short,
                                        unitId = u.id,
                                        unitTitle = u.t,
                                        sectionId = s.id,
                                        sectionTitle = s.t,
                                        title = k.t,
                                        frequency = k.f,
                                        pointsJson = json.encodeToString(k.p),
                                        pfJson = json.encodeToString(k.pf),
                                        diagramSvg = k.diagram,
                                        searchText = txt
                                    )
                                )
                            }
                        }
                    }
                }
            }

            val qEntities = questions.map { q ->
                val cleanSubs = q.parsedSubs()
                val sTxt = buildString {
                    append(q.id).append(' ').append(q.src).append(' ').append(q.stem).append(' ')
                    q.opts.forEach { append(it).append(' ') }
                    cleanSubs.forEach { append(it.text).append(' ').append(it.ans).append(' ') }
                    append(q.exp)
                }
                QuestionEntity(
                    id = q.id,
                    type = q.type,
                    kpsCsv = q.k.joinToString(","),
                    difficulty = q.d,
                    source = q.src,
                    sourceBucket = q.sourceBucket,
                    isReal = q.real,
                    isMock = q.mock,
                    needsFig = q.needsFig,
                    stem = q.stem,
                    optsJson = json.encodeToString(q.opts),
                    answer = q.ans,
                    explanation = q.exp,
                    figAsset = q.figAsset,
                    figSvg = q.figSvg,
                    subsJson = json.encodeToString(cleanSubs),
                    autoAnsJson = json.encodeToString(q.autoAns),
                    searchText = sTxt
                )
            }

            val fEntities = formulas.map { f ->
                FormulaEntity(
                    id = f.id,
                    category = f.cat,
                    name = f.n,
                    expression = f.e,
                    condition = f.c,
                    kpId = f.k
                )
            }

            val eEntities = experiments.map { e ->
                ExperimentEntity(
                    id = e.id,
                    title = e.t,
                    category = e.cat,
                    kpsCsv = e.k.joinToString(","),
                    payloadJson = json.encodeToString(e)
                )
            }

            val hEntities = handbooks.map { h ->
                HandbookEntity(
                    id = h.id,
                    title = h.t,
                    description = h.desc,
                    icon = h.icon,
                    itemsJson = json.encodeToString(h.items)
                )
            }

            db.curriculumDao().replaceCurriculum(
                books = bookEntities,
                kps = kpEntities,
                questions = qEntities,
                formulas = fEntities,
                experiments = eEntities,
                handbooks = hEntities
            )
            prefs.setDbBundleStamp(manifest.extractedAt)
        }
    }
}
