package com.druvio.app;

import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.net.Uri;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "WhatsAppLauncher")
public class WhatsAppLauncherPlugin extends Plugin {
    @PluginMethod
    public void open(PluginCall call) {
        String phone = call.getString("phone", "");
        if (!phone.matches("[0-9]{7,15}")) {
            call.reject("Invalid phone number");
            return;
        }
        Intent intent = new Intent(Intent.ACTION_VIEW, Uri.parse("https://wa.me/" + phone));
        intent.setPackage(Boolean.TRUE.equals(call.getBoolean("business", false)) ? "com.whatsapp.w4b" : "com.whatsapp");
        try {
            getActivity().startActivity(intent);
            call.resolve();
        } catch (ActivityNotFoundException exception) {
            call.reject("Selected WhatsApp app is not installed", exception);
        }
    }
}
