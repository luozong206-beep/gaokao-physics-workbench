package com.qingcheng.physics.data.local

import androidx.room.Dao
import androidx.room.Insert
import androidx.room.OnConflictStrategy
import androidx.room.Query
import androidx.room.Transaction
import com.qingcheng.physics.data.model.*
import kotlinx.coroutines.flow.Flow

@Dao
interface CurriculumDao {
    @Query("SELECT * FROM books ORDER BY sortOrder ASC")
    fun observeBooks(): Flow<List<BookEntity>>

    @Query("SELECT * FROM books ORDER BY sortOrder ASC")
    suspend fun getAllBooks(): List<BookEntity>

    @Query("SELECT * FROM knowledge_points ORDER BY id ASC")
    fun observeAllKps(): Flow<List<KnowledgePointEntity>>

    @Query("SELECT * FROM knowledge_points ORDER BY id ASC")
    suspend fun getAllKps(): List<KnowledgePointEntity>

    @Query("SELECT * FROM knowledge_points WHERE bookId = :bookId ORDER BY id ASC")
    suspend fun getKpsByBook(bookId: String): List<KnowledgePointEntity>

    @Query("SELECT * FROM knowledge_points WHERE id = :id LIMIT 1")
    suspend fun getKp(id: String): KnowledgePointEntity?

    @Query("SELECT * FROM knowledge_points WHERE title LIKE '%' || :q || '%' OR searchText LIKE '%' || :q || '%' LIMIT :limit")
    suspend fun searchKps(q: String, limit: Int = 30): List<KnowledgePointEntity>

    @Query("SELECT * FROM formulas ORDER BY id ASC")
    fun observeFormulas(): Flow<List<FormulaEntity>>

    @Query("SELECT * FROM formulas ORDER BY id ASC")
    suspend fun getAllFormulas(): List<FormulaEntity>

    @Query("SELECT * FROM experiments ORDER BY id ASC")
    fun observeExperiments(): Flow<List<ExperimentEntity>>

    @Query("SELECT * FROM experiments ORDER BY id ASC")
    suspend fun getAllExperiments(): List<ExperimentEntity>

    @Query("SELECT * FROM handbooks ORDER BY id ASC")
    fun observeHandbooks(): Flow<List<HandbookEntity>>

    @Query("SELECT * FROM handbooks ORDER BY id ASC")
    suspend fun getAllHandbooks(): List<HandbookEntity>

    @Query("SELECT * FROM questions ORDER BY id ASC")
    suspend fun getAllQuestions(): List<QuestionEntity>

    @Query("SELECT * FROM questions WHERE id = :id LIMIT 1")
    suspend fun getQuestion(id: String): QuestionEntity?

    @Query("SELECT * FROM questions WHERE id IN (:ids)")
    suspend fun getQuestionsByIds(ids: List<String>): List<QuestionEntity>

    @Query(
        "SELECT q.* FROM questions q " +
            "JOIN questions_fts fts ON q.rowid = fts.rowid " +
            "WHERE questions_fts MATCH :ftsQuery LIMIT :limit"
    )
    suspend fun searchQuestionsFts(ftsQuery: String, limit: Int = 60): List<QuestionEntity>

    @Query(
        "SELECT * FROM questions " +
            "WHERE stem LIKE '%' || :q || '%' OR source LIKE '%' || :q || '%' " +
            "LIMIT :limit"
    )
    suspend fun searchQuestionsLike(q: String, limit: Int = 60): List<QuestionEntity>

    @Query("SELECT COUNT(*) FROM questions")
    suspend fun questionCount(): Int

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insertBooks(items: List<BookEntity>)

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insertKps(items: List<KnowledgePointEntity>)

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insertQuestions(items: List<QuestionEntity>)

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insertFormulas(items: List<FormulaEntity>)

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insertExperiments(items: List<ExperimentEntity>)

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insertHandbooks(items: List<HandbookEntity>)

    @Query("DELETE FROM books")
    suspend fun clearBooks()

    @Query("DELETE FROM knowledge_points")
    suspend fun clearKps()

    @Query("DELETE FROM questions")
    suspend fun clearQuestions()

    @Query("DELETE FROM formulas")
    suspend fun clearFormulas()

    @Query("DELETE FROM experiments")
    suspend fun clearExperiments()

    @Query("DELETE FROM handbooks")
    suspend fun clearHandbooks()

    @Transaction
    suspend fun replaceCurriculum(
        books: List<BookEntity>,
        kps: List<KnowledgePointEntity>,
        questions: List<QuestionEntity>,
        formulas: List<FormulaEntity>,
        experiments: List<ExperimentEntity>,
        handbooks: List<HandbookEntity>
    ) {
        clearBooks()
        clearKps()
        clearQuestions()
        clearFormulas()
        clearExperiments()
        clearHandbooks()
        insertBooks(books)
        insertKps(kps)
        insertQuestions(questions)
        insertFormulas(formulas)
        insertExperiments(experiments)
        insertHandbooks(handbooks)
    }
}

@Dao
interface StudyProgressDao {
    @Query("SELECT * FROM attempts ORDER BY timestamp ASC")
    fun observeAttempts(): Flow<List<AttemptEntity>>

    @Query("SELECT * FROM attempts ORDER BY timestamp ASC")
    suspend fun getAllAttempts(): List<AttemptEntity>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertAttempt(item: AttemptEntity)

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertAttempts(items: List<AttemptEntity>)

    @Query("SELECT * FROM reviews ORDER BY dueAt ASC")
    fun observeReviews(): Flow<List<ReviewEntity>>

    @Query("SELECT * FROM reviews")
    suspend fun getAllReviews(): List<ReviewEntity>

    @Query("SELECT * FROM reviews WHERE key = :key LIMIT 1")
    suspend fun getReview(key: String): ReviewEntity?

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertReview(item: ReviewEntity)

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertReviews(items: List<ReviewEntity>)

    @Query("DELETE FROM reviews WHERE key = :key")
    suspend fun deleteReview(key: String)

    @Query("SELECT * FROM notes")
    fun observeNotes(): Flow<List<NoteEntity>>

    @Query("SELECT * FROM notes")
    suspend fun getAllNotes(): List<NoteEntity>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertNote(note: NoteEntity)

    @Query("DELETE FROM notes WHERE questionId = :qid")
    suspend fun deleteNote(qid: String)

    @Query("SELECT questionId FROM bookmarks")
    fun observeBookmarkIds(): Flow<List<String>>

    @Query("SELECT questionId FROM bookmarks")
    suspend fun getBookmarkIds(): List<String>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insertBookmark(item: BookmarkEntity)

    @Query("DELETE FROM bookmarks WHERE questionId = :qid")
    suspend fun deleteBookmark(qid: String)

    @Query("SELECT kpId FROM weak_kps")
    fun observeWeakKpIds(): Flow<List<String>>

    @Query("SELECT kpId FROM weak_kps")
    suspend fun getWeakKpIds(): List<String>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insertWeakKp(item: WeakKpEntity)

    @Query("DELETE FROM weak_kps WHERE kpId = :kpId")
    suspend fun deleteWeakKp(kpId: String)

    @Query("SELECT * FROM plan_days ORDER BY date ASC")
    fun observePlanDays(): Flow<List<PlanDayEntity>>

    @Query("SELECT * FROM plan_days ORDER BY date ASC")
    suspend fun getAllPlanDays(): List<PlanDayEntity>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertPlanDay(day: PlanDayEntity)

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertPlanDays(days: List<PlanDayEntity>)

    @Query("DELETE FROM plan_days WHERE id = :id")
    suspend fun deletePlanDay(id: String)

    @Query("DELETE FROM plan_days")
    suspend fun clearPlanDays()

    @Query("SELECT * FROM photo_mistakes ORDER BY createdAt DESC")
    fun observePhotoMistakes(): Flow<List<PhotoMistakeEntity>>

    @Query("SELECT * FROM photo_mistakes ORDER BY createdAt DESC")
    suspend fun getAllPhotoMistakes(): List<PhotoMistakeEntity>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertPhotoMistake(item: PhotoMistakeEntity)

    @Query("DELETE FROM photo_mistakes WHERE id = :id")
    suspend fun deletePhotoMistake(id: String)

    @Query("SELECT * FROM ai_threads ORDER BY updatedAt DESC")
    fun observeAiThreads(): Flow<List<AiThreadEntity>>

    @Query("SELECT * FROM ai_threads WHERE threadKey = :key LIMIT 1")
    suspend fun getAiThread(key: String): AiThreadEntity?

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertAiThread(item: AiThreadEntity)

    @Query("DELETE FROM ai_threads WHERE threadKey = :key")
    suspend fun deleteAiThread(key: String)

    @Query("DELETE FROM ai_threads")
    suspend fun clearAiThreads()

    @Query("SELECT * FROM ai_reports ORDER BY createdAt DESC")
    fun observeAiReports(): Flow<List<AiReportEntity>>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insertAiReport(item: AiReportEntity)

    @Query("DELETE FROM ai_reports WHERE id = :id")
    suspend fun deleteAiReport(id: String)

    @Query("SELECT * FROM lab_progress")
    fun observeLabProgress(): Flow<List<LabProgressEntity>>

    @Query("SELECT * FROM lab_progress")
    suspend fun getAllLabProgress(): List<LabProgressEntity>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertLabProgress(item: LabProgressEntity)

    @Query("DELETE FROM attempts") suspend fun clearAttempts()
    @Query("DELETE FROM reviews") suspend fun clearReviews()
    @Query("DELETE FROM notes") suspend fun clearNotes()
    @Query("DELETE FROM bookmarks") suspend fun clearBookmarks()
    @Query("DELETE FROM weak_kps") suspend fun clearWeakKps()
    @Query("DELETE FROM photo_mistakes") suspend fun clearPhotoMistakes()
    @Query("DELETE FROM ai_reports") suspend fun clearAiReports()
    @Query("DELETE FROM lab_progress") suspend fun clearLabProgress()
}
