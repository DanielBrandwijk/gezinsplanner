package nl.brandwijk.gezinsplanner

import android.app.Activity
import android.appwidget.AppWidgetManager
import android.content.ComponentName
import android.content.Intent
import android.graphics.Typeface
import android.net.Uri
import android.os.Bundle
import android.text.InputType
import android.view.View
import android.view.inputmethod.EditorInfo
import android.widget.Button
import android.widget.Switch
import android.widget.RadioGroup
import android.widget.RadioButton
import android.Manifest
import android.content.pm.PackageManager
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import androidx.glance.appwidget.updateAll
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.MainScope
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter

class MainActivity : Activity() {
    private val scope = MainScope()
    private lateinit var lijst: LinearLayout
    private val dp get() = resources.displayMetrics.density

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        Api.start(this)
        lijst = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding((24 * dp).toInt(), (56 * dp).toInt(), (24 * dp).toInt(), (32 * dp).toInt())
        }
        setContentView(ScrollView(this).apply { addView(lijst) })
    }

    override fun onResume() {
        super.onResume()
        teken()
    }

    override fun onDestroy() { scope.cancel(); super.onDestroy() }

    private fun tekst(t: String, grootte: Float = 16f, vet: Boolean = false) = TextView(this).apply {
        text = t
        textSize = grootte
        if (vet) setTypeface(typeface, Typeface.BOLD)
        setPadding(0, (6 * dp).toInt(), 0, (6 * dp).toInt())
    }.also { lijst.addView(it) }

    private fun knop(t: String, actie: () -> Unit) = Button(this).apply {
        text = t
        isAllCaps = false
        setOnClickListener { actie() }
    }.also { lijst.addView(it, LinearLayout.LayoutParams(-1, -2).apply { topMargin = (8 * dp).toInt() }) }

    private fun teken() {
        lijst.removeAllViews()
        tekst("Planner widget", 26f, true)
        if (!Api.ingelogd) inlogScherm() else overzicht()
    }

    private fun inlogScherm() {
        tekst("Log in met hetzelfde account als de Gezinsplanner (en Leeshoek).")
        val mail = EditText(this).apply { hint = "E-mailadres"; inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_EMAIL_ADDRESS; setAutofillHints(View.AUTOFILL_HINT_EMAIL_ADDRESS) }
        val ww = EditText(this).apply { hint = "Wachtwoord"; inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_PASSWORD; setAutofillHints(View.AUTOFILL_HINT_PASSWORD); imeOptions = EditorInfo.IME_ACTION_DONE }
        lijst.addView(mail); lijst.addView(ww)
        val fout = tekst("").apply { setTextColor(0xFFB3261E.toInt()); visibility = View.GONE }
        lateinit var k: Button
        k = knop("Inloggen") {
            k.isEnabled = false
            fout.visibility = View.GONE
            scope.launch {
                try {
                    withContext(Dispatchers.IO) {
                        Api.inloggen(mail.text.toString().trim(), ww.text.toString())
                        if (Api.rijen("gp_personen?select=id&limit=1").length() == 0) {
                            Api.uitloggen()
                            throw Api.Fout("Dit account hoort niet bij de gezinsplanner.")
                        }
                        Gegevens.haal(this@MainActivity)
                    }
                    Werk.plan(this@MainActivity)
                    runCatching { Push.aanmelden() }
                    PlannerWidget().updateAll(this@MainActivity)
                    teken()
                } catch (e: Exception) {
                    fout.text = e.message ?: "Inloggen lukte niet."
                    fout.visibility = View.VISIBLE
                    k.isEnabled = true
                }
            }
        }
    }

    private fun overzicht() {
        tekst("Ingelogd als ${Api.mail}")
        val stand = Gegevens.lees(this)
        val status = tekst(if (stand == null) "Nog niet bijgewerkt." else "Widget bijgewerkt om " +
            Instant.ofEpochMilli(stand.bijgewerkt).atZone(ZoneId.systemDefault()).format(DateTimeFormatter.ofPattern("HH:mm")) + ".", 14f)
        tekst("De widget wordt meteen bijgewerkt als iemand iets verandert, en verder ongeveer elk kwartier. Tik op ↻ in de widget om zelf bij te werken.", 14f)
        if (Api.meldingen && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(arrayOf(Manifest.permission.POST_NOTIFICATIONS), 1)
        }
        val schakel = Switch(this).apply {
            text = "Melding als de ander iets toevoegt of verandert"
            textSize = 16f
            isChecked = Api.meldingen
            setPadding(0, (12 * dp).toInt(), 0, (12 * dp).toInt())
            setOnCheckedChangeListener { _, aan ->
                Api.meldingen = aan
                if (aan && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
                    requestPermissions(arrayOf(Manifest.permission.POST_NOTIFICATIONS), 1)
                }
            }
        }
        lijst.addView(schakel)
        lijst.addView(Switch(this).apply {
            text = "Elke avond om half acht: wat er morgen is"
            textSize = 16f
            isChecked = Api.avondmelding
            setPadding(0, (12 * dp).toInt(), 0, (12 * dp).toInt())
            setOnCheckedChangeListener { _, aan -> Api.avondmelding = aan }
        })
        lijst.addView(Switch(this).apply {
            text = "Zondagavond om zeven uur: de komende week"
            textSize = 16f
            isChecked = Api.weekmelding
            setPadding(0, (12 * dp).toInt(), 0, (12 * dp).toInt())
            setOnCheckedChangeListener { _, aan -> Api.weekmelding = aan }
        })
        val pushTekst = tekst("Pushberichten: ${Api.pushStatus}", 13f)
        scope.launch { runCatching { Push.aanmelden() }; pushTekst.text = "Pushberichten: ${Api.pushStatus}" }

        tekst("Weergave van de widget", 16f, true)
        val groep = RadioGroup(this).apply { orientation = RadioGroup.HORIZONTAL }
        for ((code, label) in listOf("auto" to "Automatisch", "licht" to "Licht", "donker" to "Donker")) {
            groep.addView(RadioButton(this).apply {
                id = View.generateViewId()
                text = label
                textSize = 16f
                isChecked = Api.thema == code
                setPadding(0, (12 * dp).toInt(), (16 * dp).toInt(), (12 * dp).toInt())
                setOnClickListener {
                    Api.thema = code
                    scope.launch { PlannerWidget().updateAll(this@MainActivity) }
                }
            })
        }
        lijst.addView(groep)
        tekst("Automatisch volgt de instelling van je telefoon.", 14f)

        val beheer = AppWidgetManager.getInstance(this)
        val heeftWidget = beheer.getAppWidgetIds(ComponentName(this, WidgetOntvanger::class.java)).isNotEmpty()
        if (!heeftWidget && beheer.isRequestPinAppWidgetSupported) {
            knop("Widget op startscherm zetten") { beheer.requestPinAppWidget(ComponentName(this, WidgetOntvanger::class.java), null, null) }
        }
        lateinit var nu: Button
        nu = knop("Nu bijwerken") {
            nu.isEnabled = false
            status.text = "Bezig…"
            scope.launch {
                status.text = try {
                    withContext(Dispatchers.IO) { Gegevens.haal(this@MainActivity) }
                    PlannerWidget().updateAll(this@MainActivity)
                    "Widget bijgewerkt om " + java.time.LocalTime.now().format(DateTimeFormatter.ofPattern("HH:mm")) + "."
                } catch (e: Exception) { e.message ?: "Bijwerken lukte niet." }
                nu.isEnabled = true
            }
        }
        tekst("Telefoons met de widget", 16f, true)
        tekst("Een widget ziet alleen vandaag en morgen, zonder adressen en telefoonnummers. Telefoon kwijt? Koppel hem hier los. Verander dan ook je wachtwoord, want deze app blijft daar ingelogd voor de meldingen.", 14f)
        if (Api.losgekoppeld) knop("Deze widget opnieuw koppelen") { doe { Api.koppel(); Gegevens.haal(this@MainActivity) } }
        val telefoons = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
        lijst.addView(telefoons)
        scope.launch {
            val alle = withContext(Dispatchers.IO) { runCatching { Api.sleutels() }.getOrNull() }
            for (i in 0 until (alle?.length() ?: 0)) {
                val s = alle!!.getJSONObject(i)
                val laatst = s.optString("gebruikt_op").takeIf { !s.isNull("gebruikt_op") }?.let {
                    java.time.OffsetDateTime.parse(it).atZoneSameInstant(ZoneId.systemDefault()).format(DateTimeFormatter.ofPattern("d-M HH:mm"))
                } ?: "nog niet"
                telefoons.addView(Button(this@MainActivity).apply {
                    isAllCaps = false
                    text = "${s.getString("naam")} loskoppelen (laatst gebruikt: $laatst)"
                    setOnClickListener {
                        android.app.AlertDialog.Builder(this@MainActivity).setMessage("${s.getString("naam")} loskoppelen? De widget op die telefoon laat dan niets meer zien.")
                            .setPositiveButton("Loskoppelen") { _, _ -> doe { Api.trekIn(s.getLong("id")) } }.setNegativeButton("Annuleren", null).show()
                    }
                })
            }
        }
        knop("Planner openen") { startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(PLANNER))) }
        lateinit var upd: Button
        upd = knop("Zoeken naar nieuwe versie") {
            upd.isEnabled = false
            scope.launch {
                val nieuw = withContext(Dispatchers.IO) { runCatching { nieuwsteVersie() }.getOrNull() }
                upd.isEnabled = true
                when {
                    nieuw == null -> upd.text = "Zoeken lukte niet, probeer later"
                    nieuw <= huidigeVersie() -> upd.text = "Je hebt de nieuwste versie"
                    else -> startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(DOWNLOAD)))
                }
            }
        }
        knop("Uitloggen") {
            scope.launch {
                Push.afmelden()
                withContext(Dispatchers.IO) { Api.ontkoppel() }
                Api.uitloggen()
                Gegevens.wis(this@MainActivity)
                Werk.stop(this@MainActivity)
                PlannerWidget().updateAll(this@MainActivity)
                teken()
            }
        }
        tekst("Versie ${packageManager.getPackageInfo(packageName, 0).versionName}", 12f)
    }

    /** Voert iets uit op de achtergrond, werkt de widget bij en tekent het scherm opnieuw. */
    private fun doe(actie: () -> Unit) {
        scope.launch {
            val fout = withContext(Dispatchers.IO) { runCatching(actie).exceptionOrNull() }
            if (fout != null) android.widget.Toast.makeText(this@MainActivity, fout.message ?: "Dat lukte niet.", android.widget.Toast.LENGTH_LONG).show()
            Werk.nu(this@MainActivity)
            teken()
        }
    }

    private fun huidigeVersie() = packageManager.getPackageInfo(packageName, 0).longVersionCode

    /** Het buildnummer van de nieuwste widget-release op GitHub (tag widget-1.N). */
    private fun nieuwsteVersie(): Long? {
        val c = URL("https://api.github.com/repos/DanielBrandwijk/gezinsplanner/releases/latest").openConnection() as HttpURLConnection
        try {
            c.setRequestProperty("Accept", "application/vnd.github+json")
            c.connectTimeout = 10000
            val tag = JSONObject(c.inputStream.bufferedReader().use { it.readText() }).getString("tag_name")
            return tag.substringAfterLast('.').toLongOrNull()
        } finally { c.disconnect() }
    }

    companion object {
        const val DOWNLOAD = "https://github.com/DanielBrandwijk/gezinsplanner/releases/latest/download/planner-widget.apk"
    }
}
