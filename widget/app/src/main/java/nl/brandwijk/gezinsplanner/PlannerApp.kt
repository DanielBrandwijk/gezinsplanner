package nl.brandwijk.gezinsplanner

import android.app.Application

class PlannerApp : Application() {
    override fun onCreate() {
        super.onCreate()
        Api.start(this)
        if (Api.ingelogd) Werk.plan(this)
    }
}
