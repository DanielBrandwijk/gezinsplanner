package nl.brandwijk.gezinsplanner

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject
import java.time.LocalDate

/** Eén regel in de widget. */
data class Rij(
    val soort: String,      // vrij, werk, taak, eten, afs, todo
    val tijd: String?,
    val weg: Boolean,       // tijd is de vertrektijd
    val kleur: String?,
    val afk: String?,
    val tekst: String,
    val onder: String?,
    val let: Boolean,
    val cat: String?
)

class Stand(val bijgewerkt: Long, val dagen: Map<String, List<Rij>>)

private fun JSONObject.s(k: String): String? = if (!has(k) || isNull(k)) null else optString(k).takeIf { it.isNotBlank() }
private fun tijd(t: String?) = t?.take(5)
private fun JSONArray.lijst() = (0 until length()).map { getJSONObject(it) }

object Gegevens {
    private val ZINNEN = linkedMapOf("brengen" to "brengt naar school", "overblijf" to "doet de overblijf", "halen" to "haalt uit school")
    private val STANDAARD = mapOf("brengen" to "08:00", "overblijf" to "12:00", "halen" to "15:00")
    private val DAGDEEL = mapOf("hele" to "hele dag", "ochtend" to "ochtend", "middag" to "middag")

    /** Haalt vandaag en morgen op en bewaart ze voor de widget. */
    fun haal(context: Context) {
        Api.start(context)
        val van = LocalDate.now()
        val tot = van.plusDays(2)
        val args = JSONObject().put("van", van.toString()).put("tot", tot.toString())
        val personen = Api.rijen("gp_personen?select=id,naam,afkorting,kleur,soort").lijst().associateBy { it.getString("id") }
        val ov = Api.rpc("gp_overzicht", args).lijst()
        val ag = Api.rpc("gp_agenda", args).lijst()
        val todos = Api.rijen("gp_todo?select=tekst,wie_id,datum&klaar=is.false&datum=lte.$tot&order=datum.asc").lijst()

        fun naam(id: String?) = id?.let { personen[it]?.s("naam") }
        // Bij samen: meervoud, "brengen" in plaats van "brengt".
        fun vervoeg(id: String?, zin: String): String {
            if (id?.let { personen[it]?.s("soort") } != "samen") return zin
            val eerste = zin.substringBefore(" ")
            val mv = mapOf("brengt" to "brengen", "haalt" to "halen", "doet" to "doen")[eerste] ?: return zin
            return mv + zin.removePrefix(eerste)
        }
        fun rondje(id: String?): Pair<String?, String?> {
            val p = id?.let { personen[it] } ?: return null to null
            return p.s("kleur") to (p.s("afkorting") ?: p.s("naam")?.take(1))
        }

        val dagen = JSONObject()
        for (d in listOf(van, van.plusDays(1), tot)) {
            val ds = d.toString()
            val rijen = JSONArray()
            fun voeg(r: Rij) = rijen.put(JSONObject()
                .put("soort", r.soort).put("tijd", r.tijd).put("weg", r.weg).put("kleur", r.kleur).put("afk", r.afk)
                .put("tekst", r.tekst).put("onder", r.onder).put("let", r.let).put("cat", r.cat))
            val dag = ov.filter { it.s("datum") == ds }
            val boven = mutableListOf<Rij>()
            val lijn = mutableListOf<Pair<String, Rij>>()
            val onder = mutableListOf<Rij>()
            dag.firstOrNull { it.s("taak") == "vrij" }?.let { boven += Rij("vrij", null, false, "#B07800", null, "${it.s("tekst") ?: "Vrij"}, geen school", null, false, null) }
            dag.filter { it.s("taak") == "werk" }.forEach {
                val (k, a) = rondje(it.s("wie_id"))
                boven += Rij("werk", null, false, k, a, "${naam(it.s("wie_id")) ?: "Iemand"} werkt", DAGDEEL[it.s("tekst")], false, null)
            }
            dag.firstOrNull { it.s("taak") == "oppas" && !it.optBoolean("vervalt") }?.let {
                val (k, a) = rondje(it.s("wie_id"))
                boven += Rij("werk", null, false, k, a, "${naam(it.s("wie_id")) ?: "Oppas"} past op", null, it.optBoolean("waarschuwing"), null)
            }
            for ((taak, zin) in ZINNEN) {
                val r = dag.firstOrNull { it.s("taak") == taak } ?: continue
                if (r.optBoolean("vervalt")) continue
                val (k, a) = rondje(r.s("wie_id"))
                val t = tijd(r.s("tijd"))
                lijn += (t ?: STANDAARD[taak]!!) to Rij("taak", t, false, k, a, "${naam(r.s("wie_id")) ?: "Iemand"} ${vervoeg(r.s("wie_id"), zin)}", null, r.optBoolean("waarschuwing"), null)
            }
            ag.filter { it.s("datum") == ds && !it.optBoolean("gaat_niet_door") }
                .filter { val k = it.optJSONArray("keuzes"); k == null || k.length() == 0 || it.s("keuze") != null }
                .forEach { a ->
                    val nr = a.optInt("dag_nr", 1)
                    val n = a.optInt("dagen", 1)
                    val laatste = n > 1 && nr == n && a.s("eind_tijd") != null
                    val onderTekst = listOfNotNull(
                        if (laatste) "tot ${tijd(a.s("eind_tijd"))}" else null,
                        a.s("plek") ?: if (a.optBoolean("plek_wisselt")) "plek nog invullen" else null,
                        naam(a.s("brengt_id"))?.let { "$it ${vervoeg(a.s("brengt_id"), "brengt")}" },
                        naam(a.s("haalt_id"))?.let { "$it ${vervoeg(a.s("haalt_id"), "haalt")}" }
                    ).joinToString(" · ").ifBlank { null }
                    val titel = a.s("titel").orEmpty() + (a.s("keuze")?.let { ": $it" } ?: "") + (if (n > 1) " (dag $nr/$n)" else "")
                    val t = if (laatste) tijd(a.s("eind_tijd")) else tijd(a.s("vertrek") ?: a.s("begin_tijd"))
                    val wie = a.s("brengt_id") ?: a.s("haalt_id") ?: a.optJSONArray("personen")?.optString(0)
                    val kleur = if (a.s("categorie") == "medisch") "#C4453B" else rondje(wie).first
                    lijn += (t ?: "00:00") to Rij("afs", t, a.s("vertrek") != null, kleur, null, titel, onderTekst,
                        a.optBoolean("waarschuwing_brengen") || a.optBoolean("waarschuwing_halen"), a.s("categorie"))
                }
            dag.firstOrNull { it.s("taak") == "eten" }?.let {
                if (!it.optBoolean("vervalt") && it.s("tekst") != null) onder += Rij("eten", null, false, null, null, "Vanavond: ${it.s("tekst")}", null, false, null)
            }
            todos.filter { val td = it.s("datum"); td == ds || (d == van && td != null && td < ds) }.forEach {
                val laat = (it.s("datum") ?: ds) < ds
                onder += Rij("todo", null, false, null, null, it.s("tekst").orEmpty(), naam(it.s("wie_id")), laat, null)
            }
            (boven + lijn.sortedBy { it.first }.map { it.second } + onder).forEach(::voeg)
            dagen.put(ds, rijen)
        }
        context.getSharedPreferences("gegevens", Context.MODE_PRIVATE).edit()
            .putString("json", JSONObject().put("bijgewerkt", System.currentTimeMillis()).put("dagen", dagen).toString())
            .commit()
    }

    fun lees(context: Context): Stand? {
        val t = context.getSharedPreferences("gegevens", Context.MODE_PRIVATE).getString("json", null) ?: return null
        return runCatching {
            val j = JSONObject(t)
            val d = j.getJSONObject("dagen")
            Stand(j.getLong("bijgewerkt"), d.keys().asSequence().associateWith { k ->
                d.getJSONArray(k).lijst().map {
                    Rij(it.getString("soort"), it.s("tijd"), it.optBoolean("weg"), it.s("kleur"), it.s("afk"),
                        it.getString("tekst"), it.s("onder"), it.optBoolean("let"), it.s("cat"))
                }
            })
        }.getOrNull()
    }

    fun wis(context: Context) {
        context.getSharedPreferences("gegevens", Context.MODE_PRIVATE).edit().clear().commit()
    }
}
