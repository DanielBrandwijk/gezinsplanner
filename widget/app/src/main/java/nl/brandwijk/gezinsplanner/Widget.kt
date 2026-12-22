package nl.brandwijk.gezinsplanner

import android.content.Context
import android.content.Intent
import android.net.Uri
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.glance.GlanceId
import androidx.glance.GlanceModifier
import androidx.glance.LocalSize
import androidx.glance.action.Action
import androidx.glance.action.ActionParameters
import androidx.glance.action.clickable
import androidx.glance.action.actionStartActivity
import androidx.glance.appwidget.GlanceAppWidget
import androidx.glance.appwidget.GlanceAppWidgetReceiver
import androidx.glance.appwidget.SizeMode
import androidx.glance.appwidget.action.ActionCallback
import androidx.glance.appwidget.action.actionRunCallback
import androidx.glance.appwidget.action.actionStartActivity
import androidx.glance.appwidget.appWidgetBackground
import androidx.glance.appwidget.cornerRadius
import androidx.glance.appwidget.lazy.LazyColumn
import androidx.glance.appwidget.lazy.items
import androidx.glance.appwidget.provideContent
import androidx.glance.background
import androidx.glance.layout.Alignment
import androidx.glance.layout.Box
import androidx.glance.layout.Column
import androidx.glance.layout.Row
import androidx.glance.layout.Spacer
import androidx.glance.layout.fillMaxSize
import androidx.glance.layout.fillMaxWidth
import androidx.glance.layout.height
import androidx.glance.layout.padding
import androidx.glance.layout.size
import androidx.glance.layout.width
import androidx.glance.text.FontWeight
import androidx.glance.text.Text
import androidx.glance.text.TextStyle
import androidx.glance.unit.ColorProvider
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.util.Locale
import androidx.glance.color.ColorProvider as DagNacht

const val PLANNER = "https://danielbrandwijk.github.io/gezinsplanner/"

private val ACHTER = DagNacht(day = Color(0xFFFFFFFF), night = Color(0xFF172229))
private val TEKST = DagNacht(day = Color(0xFF1B2A33), night = Color(0xFFE8EEF1))
private val ZACHT = DagNacht(day = Color(0xFF5B6B73), night = Color(0xFFA9B6BC))
private val ACCENT = DagNacht(day = Color(0xFF1F6F8B), night = Color(0xFF7CC4DE))
private val ROOD = DagNacht(day = Color(0xFFB3261E), night = Color(0xFFFF8A80))
private val GOUD = DagNacht(day = Color(0xFFB07800), night = Color(0xFFF2C14E))
private val TINT = DagNacht(day = Color(0xFFE6EFF2), night = Color(0xFF22323A))
private val WIT = ColorProvider(Color.White)

private val NL = Locale.forLanguageTag("nl-NL")
private fun dagNaam(d: LocalDate) = d.format(DateTimeFormatter.ofPattern("EEE d MMM", NL)).replace(".", "")

fun openDag(datum: LocalDate?): Action = actionStartActivity(
    Intent(Intent.ACTION_VIEW, Uri.parse(PLANNER + if (datum != null) "#/dag/$datum" else "")).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
)

private fun kleur(hex: String?): ColorProvider =
    runCatching { ColorProvider(Color(android.graphics.Color.parseColor(hex))) }.getOrDefault(ColorProvider(Color(0xFF5B6870)))

class PlannerWidget : GlanceAppWidget() {
    override val sizeMode = SizeMode.Exact

    override suspend fun provideGlance(context: Context, id: GlanceId) {
        Api.start(context)
        val stand = Gegevens.lees(context)
        val ingelogd = Api.ingelogd
        val fout = context.getSharedPreferences("gegevens", Context.MODE_PRIVATE).getString("fout", null)
        provideContent { Inhoud(stand, ingelogd, fout) }
    }
}

class WidgetOntvanger : GlanceAppWidgetReceiver() {
    override val glanceAppWidget = PlannerWidget()
    override fun onEnabled(context: Context) {
        super.onEnabled(context)
        Werk.plan(context)
        Werk.nu(context)
    }
}

class Ververs : ActionCallback {
    override suspend fun onAction(context: Context, glanceId: GlanceId, parameters: ActionParameters) { Werk.nu(context) }
}

@Composable
private fun Inhoud(stand: Stand?, ingelogd: Boolean, fout: String?) {
    val vandaag = LocalDate.now()
    val morgen = vandaag.plusDays(1)
    val groot = LocalSize.current.height >= 200.dp
    Column(GlanceModifier.fillMaxSize().appWidgetBackground().background(ACHTER).cornerRadius(20.dp).padding(start = 14.dp, end = 6.dp, top = 8.dp, bottom = 6.dp)) {
        Row(GlanceModifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
            Text("Vandaag  ", style = TextStyle(color = TEKST, fontSize = 16.sp, fontWeight = FontWeight.Bold), modifier = GlanceModifier.clickable(openDag(vandaag)))
            Text(dagNaam(vandaag), style = TextStyle(color = ZACHT, fontSize = 13.sp), maxLines = 1, modifier = GlanceModifier.defaultWeight().clickable(openDag(vandaag)))
            Box(GlanceModifier.size(40.dp).cornerRadius(20.dp).clickable(actionRunCallback<Ververs>()), contentAlignment = Alignment.Center) {
                Text("↻", style = TextStyle(color = ACCENT, fontSize = 20.sp, fontWeight = FontWeight.Bold))
            }
        }
        if (!ingelogd) {
            Melding("Open de app Planner widget en log in.", null)
            return@Column
        }
        val rijenVandaag = stand?.dagen?.get(vandaag.toString())
        if (rijenVandaag == null) {
            Melding(fout ?: "Wordt bijgewerkt…", vandaag)
            return@Column
        }
        val rijenMorgen = stand.dagen[morgen.toString()]
        LazyColumn(GlanceModifier.fillMaxWidth().defaultWeight()) {
            if (rijenVandaag.isEmpty()) item { Leeg("Niets bijzonders", vandaag) }
            items(rijenVandaag) { RijView(it, vandaag) }
            if (groot) {
                item {
                    Row(GlanceModifier.fillMaxWidth().padding(top = 10.dp, bottom = 2.dp).clickable(openDag(morgen)), verticalAlignment = Alignment.CenterVertically) {
                        Text("Morgen  ", style = TextStyle(color = TEKST, fontSize = 16.sp, fontWeight = FontWeight.Bold))
                        Text(dagNaam(morgen), style = TextStyle(color = ZACHT, fontSize = 13.sp), maxLines = 1)
                    }
                }
                if (rijenMorgen == null) item { Leeg("Nog niet bijgewerkt", morgen) }
                else if (rijenMorgen.isEmpty()) item { Leeg("Niets bijzonders", morgen) }
                else items(rijenMorgen) { RijView(it, morgen) }
            }
            item {
                val tijd = Instant.ofEpochMilli(stand.bijgewerkt).atZone(ZoneId.systemDefault())
                val wanneer = if (tijd.toLocalDate() == vandaag) tijd.format(DateTimeFormatter.ofPattern("HH:mm")) else dagNaam(tijd.toLocalDate()) + tijd.format(DateTimeFormatter.ofPattern(" HH:mm"))
                Text("Bijgewerkt $wanneer" + (fout?.let { " · $it" } ?: ""), style = TextStyle(color = ZACHT, fontSize = 11.sp), maxLines = 1,
                    modifier = GlanceModifier.padding(top = 6.dp, bottom = 2.dp))
            }
        }
    }
}

@Composable
private fun Melding(tekst: String, datum: LocalDate?) {
    Box(GlanceModifier.fillMaxSize().clickable(if (datum == null) actionStartActivity<MainActivity>() else openDag(datum)), contentAlignment = Alignment.Center) {
        Text(tekst, style = TextStyle(color = ZACHT, fontSize = 14.sp))
    }
}

@Composable
private fun Leeg(tekst: String, datum: LocalDate) {
    Text(tekst, style = TextStyle(color = ZACHT, fontSize = 13.sp), modifier = GlanceModifier.fillMaxWidth().padding(vertical = 4.dp).clickable(openDag(datum)))
}

@Composable
private fun RijView(r: Rij, datum: LocalDate) {
    Row(GlanceModifier.fillMaxWidth().padding(vertical = 3.dp).clickable(openDag(datum)), verticalAlignment = Alignment.CenterVertically) {
        Box(GlanceModifier.width(46.dp), contentAlignment = Alignment.CenterStart) {
            when {
                r.afk != null -> Box(GlanceModifier.size(28.dp).background(kleur(r.kleur)).cornerRadius(14.dp), contentAlignment = Alignment.Center) {
                    Text(r.afk, style = TextStyle(color = WIT, fontSize = 11.sp, fontWeight = FontWeight.Bold), maxLines = 1)
                }
                r.soort == "afs" -> Column {
                    if (r.weg) Text("weg", style = TextStyle(color = ZACHT, fontSize = 10.sp))
                    Text(r.tijd ?: if (r.cat == "belangrijk") "★" else "", style = TextStyle(
                        color = when (r.cat) { "medisch" -> ROOD; "belangrijk" -> GOUD; else -> ACCENT },
                        fontSize = 14.sp, fontWeight = FontWeight.Bold))
                }
                else -> Box(GlanceModifier.size(28.dp).background(TINT).cornerRadius(if (r.soort == "todo") 6.dp else 14.dp), contentAlignment = Alignment.Center) {
                    Text(when (r.soort) { "eten" -> "🍲"; "vrij" -> "☀"; "todo" -> ""; else -> "•" }, style = TextStyle(fontSize = 13.sp, color = TEKST))
                }
            }
        }
        Column(GlanceModifier.defaultWeight()) {
            val teken = when (r.cat) { "medisch" -> "✚ "; "belangrijk" -> "★ "; else -> "" }
            Text(teken + r.tekst, style = TextStyle(color = TEKST, fontSize = 14.sp, fontWeight = if (r.soort == "todo" || r.soort == "eten") FontWeight.Normal else FontWeight.Medium), maxLines = 1)
            val onder = listOfNotNull(r.onder, if (r.let) (if (r.soort == "todo") "te laat" else "let op") else null).joinToString(" · ")
            if (onder.isNotEmpty()) Text(onder, style = TextStyle(color = if (r.let) ROOD else ZACHT, fontSize = 12.sp), maxLines = 1)
        }
        if (r.soort == "taak" && r.tijd != null) {
            Spacer(GlanceModifier.width(6.dp))
            Text(r.tijd, style = TextStyle(color = ZACHT, fontSize = 13.sp), modifier = GlanceModifier.padding(end = 8.dp))
        }
    }
}
