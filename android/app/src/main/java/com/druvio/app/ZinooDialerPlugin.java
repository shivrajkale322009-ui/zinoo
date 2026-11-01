package com.druvio.app;

import android.content.Intent;
import android.net.Uri;
import android.util.Log;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.druvio.app.dialer.DialerActivity;

@CapacitorPlugin(name = "ZinooDialer")
public class ZinooDialerPlugin extends Plugin {
    private static final String TAG = "ZinooDialerPlugin";

    @PluginMethod
    public void open(PluginCall call) {
        String number = call.getString("number", "");
        String leadId = call.getString("leadId", "");
        String leadCollection = call.getString("leadCollection", "");
        String uid = call.getString("uid", "");
        
        Log.d(TAG, "Opening Zinoo dialer - Number: " + number + ", LeadID: " + leadId + ", UID: " + uid);
        
        Intent intent = new Intent(getContext(), DialerActivity.class);
        if (number != null && !number.trim().isEmpty()) {
            intent.setData(Uri.parse("tel:" + Uri.encode(number.trim())));
        }
        intent.putExtra("com.druvio.app.dialer.LEAD_ID", leadId);
        intent.putExtra("com.druvio.app.dialer.LEAD_COLLECTION", leadCollection);
        if (uid != null && !uid.trim().isEmpty()) {
            intent.putExtra("com.druvio.app.dialer.UID", uid.trim());
            com.druvio.app.dialer.DialerRepository.INSTANCE.setExplicitUid(getContext(), uid.trim());
        }
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        
        getActivity().runOnUiThread(() -> {
            try {
                Log.d(TAG, "Starting DialerActivity with intent: " + intent);
                getContext().startActivity(intent);
                JSObject result = new JSObject();
                result.put("opened", true);
                call.resolve(result);
                Log.d(TAG, "DialerActivity started successfully");
            } catch (Exception e) {
                Log.e(TAG, "Failed to start DialerActivity: " + e.getMessage(), e);
                // Fallback to system dialer only if Zinoo dialer completely fails
                try {
                    Intent dialIntent = new Intent(Intent.ACTION_DIAL);
                    if (number != null && !number.trim().isEmpty()) {
                        dialIntent.setData(Uri.parse("tel:" + Uri.encode(number.trim())));
                    }
                    dialIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                    getContext().startActivity(dialIntent);
                    JSObject fallbackResult = new JSObject();
                    fallbackResult.put("opened", true);
                    fallbackResult.put("fallback", true);
                    call.resolve(fallbackResult);
                    Log.d(TAG, "Fallback to system dialer succeeded");
                } catch (Exception fallbackError) {
                    Log.e(TAG, "System dialer also failed: " + fallbackError.getMessage(), fallbackError);
                    call.reject("Could not launch any dialer: " + e.getMessage());
                }
            }
        });
    }
}
