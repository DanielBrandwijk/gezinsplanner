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

private val ACHTER: ColorProvider get() = thema(0xFFFBF9F6, 0xFF1F1C19)
private val TEKST: ColorProvider get() = thema(0xFF2B2622, 0xFFF1EBE4)
private val ZACHT: ColorProvider get() = thema(0xFF8A7F74, 0xFFB2A698)
private val ACCENT: ColorProvider get() = thema(0xFF2A6B72, 0xFF7FC4C9)
private val ROOD: ColorProvider get() = thema(0xFFB3261E, 0xFFFF8A80)
private val GOUD: ColorProvider get() = thema(0xFFB07800, 0xFFF2C14E)
private val TINT: ColorProvider get() = thema(0xFFEFE8DF, 0xFF332D27)
private val WIT = ColorProvider(Color.White)

// Licht, donker of automatisch (zoals de telefoon), gekozen in de app.
private fun thema(dag: Long, nacht: Long): ColorProvider = when (Api.thema) {
    "licht" -> ColorProvider(Color(dag))
    "donker" -> ColorProvider(Color(nacht))
    else -> DagNacht(day = Color(dag), night = Color(nacht))
}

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
    // Na zes uur 's avonds is vandaag bijna voorbij: dan staat morgen bovenaan en vandaag eronder.
    val avond = java.time.LocalTime.now().hour >= Werk.AVOND
    val nu = LocalDate.now()
    val vandaag = if (avond) nu.plusDays(1) else nu       // de bovenste dag
    val morgen = if (avond) nu else nu.plusDays(1)        // de onderste dag
    val kop1 = if (avond) "Morgen  " else "Vandaag  "
    val kop2 = if (avond) "Vandaag  " else "Morgen  "
    val groot = LocalSize.current.height >= 200.dp
    Column(GlanceModifier.fillMaxSize().appWidgetBackground().background(ACHTER).cornerRadius(20.dp).padding(start = 14.dp, end = 6.dp, top = 8.dp, bottom = 6.dp)) {
        Row(GlanceModifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
            Text(kop1, style = TextStyle(color = TEKST, fontSize = 16.sp, fontWeight = FontWeight.Bold), modifier = GlanceModifier.clickable(openDag(vandaag)))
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
            Melding(fout ?: "Wordt bijgewerkt…", if (Api.losgekoppeld) null else vandaag)
            return@Column
        }
        // Eén opvallende regel voor wat nog geregeld moet worden; wat vandaag al voorbij is telt niet meer.
        val klok = java.time.LocalTime.now().toString().take(5)
        val zichtbaar = if (groot) setOf(nu.toString(), nu.plusDays(1).toString()) else setOf(vandaag.toString())
        val open = stand.let.filter { it.datum in zichtbaar && (it.datum > nu.toString() || it.tijd == null || it.tijd >= klok) }
        open.firstOrNull()?.let { l ->
            val dag = if (l.datum == vandaag.toString()) "" else kop2.trim() + ": "
            val meer = if (open.size > 1) " (en nog ${open.size - 1})" else ""
            Text(dag + l.tekst + meer, style = TextStyle(color = WIT, fontSize = 15.sp, fontWeight = FontWeight.Bold), maxLines = 2,
                modifier = GlanceModifier.fillMaxWidth().padding(horizontal = 10.dp, vertical = 6.dp).background(ColorProvider(Color(0xFFB3261E))).cornerRadius(8.dp)
                    .clickable(openDag(LocalDate.parse(l.datum))))
        }
        val rijenMorgen = stand.dagen[morgen.toString()]
        LazyColumn(GlanceModifier.fillMaxWidth().defaultWeight()) {
            if (rijenVandaag.isEmpty()) item { Leeg("Niets gepland", vandaag) }
            items(rijenVandaag) { RijView(it, vandaag) }
            if (groot) {
                item {
                    Row(GlanceModifier.fillMaxWidth().padding(top = 10.dp, bottom = 2.dp).clickable(openDag(morgen)), verticalAlignment = Alignment.CenterVertically) {
                        Text(kop2, style = TextStyle(color = TEKST, fontSize = 16.sp, fontWeight = FontWeight.Bold))
                        Text(dagNaam(morgen), style = TextStyle(color = ZACHT, fontSize = 13.sp), maxLines = 1)
                    }
                }
                if (rijenMorgen == null) item { Leeg("Nog niet bijgewerkt", morgen) }
                else if (rijenMorgen.isEmpty()) item { Leeg("Niets gepland", morgen) }
                else items(rijenMorgen) { RijView(it, morgen) }
            }
            item {
                val tijd = Instant.ofEpochMilli(stand.bijgewerkt).atZone(ZoneId.systemDefault())
                val wanneer = if (tijd.toLocalDate() == nu) tijd.format(DateTimeFormatter.ofPattern("HH:mm")) else dagNaam(tijd.toLocalDate()) + tijd.format(DateTimeFormatter.ofPattern(" HH:mm"))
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
    val boven = r.soort == "werk" || r.soort == "vrij"
    Row(GlanceModifier.fillMaxWidth().padding(vertical = 3.dp).clickable(openDag(datum)), verticalAlignment = Alignment.CenterVertically) {
        // Tijd
        Box(GlanceModifier.width(42.dp), contentAlignment = Alignment.CenterEnd) {
            when {
                r.tijd != null -> Column(horizontalAlignment = Alignment.End) {
                    if (r.weg) Text("weg", style = TextStyle(color = ZACHT, fontSize = 10.sp))
                    Text(r.tijd, style = TextStyle(color = when (r.cat) { "medisch" -> ROOD; "belangrijk" -> GOUD; else -> TEKST }, fontSize = 13.sp, fontWeight = FontWeight.Bold))
                }
                r.soort == "eten" -> Text("🍲", style = TextStyle(fontSize = 13.sp))
                r.soort == "todo" -> Box(GlanceModifier.size(14.dp).background(TINT).cornerRadius(4.dp)) {}
                r.soort == "afs" -> Text(if (r.cat == "belangrijk") "★" else "dag", style = TextStyle(color = if (r.cat == "belangrijk") GOUD else ZACHT, fontSize = 11.sp, fontWeight = FontWeight.Bold))
                else -> Text("", style = TextStyle(fontSize = 1.sp))
            }
        }
        Spacer(GlanceModifier.width(10.dp))
        // Stip in de kleur van de persoon
        Box(GlanceModifier.size(10.dp).background(if (r.kleur != null) kleur(r.kleur) else TINT).cornerRadius(5.dp)) {}
        Spacer(GlanceModifier.width(10.dp))
        Column(GlanceModifier.defaultWeight()) {
            val teken = when (r.cat) { "medisch" -> "✚ "; "belangrijk" -> "★ "; else -> "" }
            val tekst = if (boven && r.onder != null) "${r.tekst} · ${r.onder}" else r.tekst
            Text(teken + tekst, style = TextStyle(color = TEKST, fontSize = 14.sp, fontWeight = if (r.soort == "todo" || r.soort == "eten") FontWeight.Normal else FontWeight.Medium), maxLines = 1)
            val onder = listOfNotNull(if (boven) null else r.onder, if (r.let) (if (r.soort == "todo") "te laat" else "let op") else null).joinToString(" · ")
            if (onder.isNotEmpty()) Text(onder, style = TextStyle(color = if (r.let) ROOD else ZACHT, fontSize = 12.sp), maxLines = 1)
        }
    }
}
