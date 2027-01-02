package com.island.companion

import android.content.res.Resources
import java.time.LocalDate
import java.time.YearMonth

internal data class AndroidRelease(
    val version: String,
    val date: LocalDate,
    val summary: List<String>,
    val details: List<String> = emptyList(),
    val milestone: Boolean = false
) {
    val month = YearMonth.from(date).toString()
}

// Newest Android versionName first. Several APK builds may share one release.
internal fun Resources.androidChangelog() = listOf(
    AndroidRelease(
        version = "4.3.10",
        date = LocalDate.parse("2027-01-02"),
        summary = getStringArray(R.array.changelog_4_3_10_summary).toList(),
        details = getStringArray(R.array.changelog_4_3_10_details).toList()
    ),
    AndroidRelease(
        version = "4.3.9",
        date = LocalDate.parse("2027-01-02"),
        summary = getStringArray(R.array.changelog_4_3_9_summary).toList()
    ),
    AndroidRelease(
        version = "4.3.8",
        date = LocalDate.parse("2027-01-01"),
        summary = getStringArray(R.array.changelog_4_3_8_summary).toList(),
        details = getStringArray(R.array.changelog_4_3_8_details).toList()
    ),
    AndroidRelease(
        version = "2.2.0",
        date = LocalDate.parse("2026-12-10"),
        summary = getStringArray(R.array.changelog_2_2_0_summary).toList(),
        details = getStringArray(R.array.changelog_2_2_0_details).toList(),
        milestone = true
    )
)

internal const val MILESTONES = "milestones"
private val versionTerm = Regex("""v\d+|v?\d+\.\d+(?:\.\d+)?""")

internal class ReleaseQuery(query: String) {
    private val terms = query.lowercase().split(Regex("""\s+""")).filter(String::isNotEmpty).distinct()
    val versions = terms.filter(versionTerm::matches)
    val keywords = terms - versions.toSet()

    fun matches(release: AndroidRelease, scope: String): Boolean {
        when (scope) {
            MILESTONES -> if (!release.milestone) return false
            else -> if (scope.isNotEmpty() && scope != release.month) return false
        }
        // Match whole version components so v4.3 does not pick up v4.30.
        if (versions.any { !(release.version + ".").startsWith(it.removePrefix("v") + ".") }) return false
        return keywords.all { word ->
            release.summary.any { it.contains(word, ignoreCase = true) } ||
                release.details.any { it.contains(word, ignoreCase = true) }
        }
    }
}
