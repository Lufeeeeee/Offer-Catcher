package com.offercatcher.app

import android.app.Application
import com.tom_roush.pdfbox.android.PDFBoxResourceLoader

class OfferCatcherApp : Application() {
    override fun onCreate() {
        super.onCreate()
        runCatching { PDFBoxResourceLoader.init(applicationContext) }
    }
}
