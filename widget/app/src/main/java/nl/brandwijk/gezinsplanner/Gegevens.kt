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
    private val TAKEN = linkedMapOf("oppas" to "Oppas", "brengen" to "Brengen school", "overblijf" to "Overblijf", "halen" to "Halen school")
    private val DAGDEEL = mapOf("hele" to "hele dag", "ochtend" to "ochtend", "middag" to "middag")

    /** Haalt vandaag en morgen op en bewaart ze voor de widget. */
    fun haal(context: Context) {
        Api.start(context)
        val van = LocalDate.now()
        val tot = van.plusDays(1)
        val args = JSONObject().put("van", van.toString()).put("tot", tot.toString())
        val personen = Api.rijen("gp_personen?select=id,naam,afkorting,kleur").lijst().associateBy { it.getString("id") }
        val ov = Api.rpc("gp_overzicht", args).lijst()
        val ag = Api.rpc("gp_agenda", args).lijst()
        val todos = Api.rijen("gp_todo?select=tekst,wie_id,datum&klaar=is.false&datum=lte.$tot&order=datum.asc").lijst()

        fun naam(id: String?) = id?.let { personen[it]?.s("naam") }
        fun rondje(id: String?): Pair<String?, String?> {
            val p = id?.let { personen[it] } ?: return null to null
            return p.s("kleur") to (p.s("afkorting") ?: p.s("naam")?.take(1))
        }

        val dagen = JSONObject()
        for (d in listOf(van, tot)) {
            val ds = d.toString()
            val rijen = JSONArray()
            fun voeg(r: Rij) = rijen.put(JSONObject()
                .put("soort", r.soort).put("tijd", r.tijd).put("weg", r.weg).put("kleur", r.kleur).put("afk", r.afk)
                .put("tekst", r.tekst).put("onder", r.onder).put("let", r.let).put("cat", r.cat))
            val dag = ov.filter { it.s("datum") == ds }
            dag.firstOrNull { it.s("taak") == "vrij" }?.let { voeg(Rij("vrij", null, false, null, null, "${it.s("tekst") ?: "Vrij"}, geen school", null, false, null)) }
            dag.filter { it.s("taak") == "werk" }.forEach {
                val (k, a) = rondje(it.s("wie_id"))
                voeg(Rij("werk", null, false, k, a, "${naam(it.s("wie_id")) ?: "Iemand"} werkt", DAGDEEL[it.s("tekst")], false, null))
            }
            for ((taak, label) in TAKEN) {
                val r = dag.firstOrNull { it.s("taak") == taak } ?: continue
                if (r.optBoolean("vervalt")) continue
                val (k, a) = rondje(r.s("wie_id"))
                voeg(Rij("taak", tijd(r.s("tijd")), false, k, a, label, naam(r.s("wie_id")), r.optBoolean("waarschuwing"), null))
            }
            dag.firstOrNull { it.s("taak") == "eten" }?.let {
                if (!it.optBoolean("vervalt") && it.s("tekst") != null) voeg(Rij("eten", null, false, null, null, it.s("tekst")!!, null, false, null))
            }
            ag.filter { it.s("datum") == ds && !it.optBoolean("gaat_niet_door") }
                .filter { val k = it.optJSONArray("keuzes"); k == null || k.length() == 0 || it.s("keuze") != null }
                .sortedBy { it.s("vertrek") ?: it.s("begin_tijd") ?: "" }
                .forEach { a ->
                    val onder = listOfNotNull(
                        a.s("plek") ?: if (a.optBoolean("plek_wisselt")) "plek nog invullen" else null,
                        naam(a.s("brengt_id"))?.let { "$it brengt" },
                        naam(a.s("haalt_id"))?.let { "$it haalt" }
                    ).joinToString(" · ").ifBlank { null }
                    val titel = a.s("titel").orEmpty() + (a.s("keuze")?.let { ": $it" } ?: "")
                    val weg = a.s("vertrek") != null
                    voeg(Rij("afs", tijd(a.s("vertrek") ?: a.s("begin_tijd")), weg, null, null, titel, onder,
                        a.optBoolean("waarschuwing_brengen") || a.optBoolean("waarschuwing_halen"), a.s("categorie")))
                }
            todos.filter { val td = it.s("datum"); td == ds || (d == van && td != null && td < ds) }.forEach {
                val laat = (it.s("datum") ?: ds) < ds
                voeg(Rij("todo", null, false, null, null, it.s("tekst").orEmpty(), naam(it.s("wie_id")), laat, null))
            }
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
