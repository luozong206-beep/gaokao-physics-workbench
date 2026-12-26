package com.qingcheng.physics.data.local

import android.content.Context
import androidx.room.Database
import androidx.room.Room
import androidx.room.RoomDatabase
import com.qingcheng.physics.data.model.*

@Database(
    entities = [
        BookEntity::class,
        KnowledgePointEntity::class,
        QuestionEntity::class,
        QuestionFtsEntity::class,
        FormulaEntity::class,
        ExperimentEntity::class,
        HandbookEntity::class,
        AttemptEntity::class,
        ReviewEntity::class,
        NoteEntity::class,
        BookmarkEntity::class,
        WeakKpEntity::class,
        PlanDayEntity::class,
        PhotoMistakeEntity::class,
        AiThreadEntity::class,
        AiReportEntity::class,
        LabProgressEntity::class
    ],
    version = 1,
    exportSchema = true
)
abstract class AppDatabase : RoomDatabase() {
    abstract fun curriculumDao(): CurriculumDao
    abstract fun progressDao(): StudyProgressDao

    companion object {
        @Volatile
        private var INSTANCE: AppDatabase? = null

        fun getInstance(context: Context): AppDatabase {
            return INSTANCE ?: synchronized(this) {
                INSTANCE ?: Room.databaseBuilder(
                    context.applicationContext,
                    AppDatabase::class.java,
                    "physics_workbench_native.db"
                )
                    .setJournalMode(RoomDatabase.JournalMode.WRITE_AHEAD_LOGGING)
                    .fallbackToDestructiveMigration()
                    .build()
                    .also { INSTANCE = it }
            }
        }
    }
}
