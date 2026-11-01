package com.druvio.app.notifications;

import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.content.Context;
import android.content.Intent;
import android.media.AudioAttributes;
import android.net.Uri;
import android.os.Build;
import android.util.Log;

import com.druvio.app.BuildConfig;
import com.druvio.app.R;
import com.google.firebase.messaging.FirebaseMessaging;

import java.util.Map;

public final class DruvioFcmManager {
    public static final String CHANNEL_ID = "zinoo_default_v2";
    public static final String TOPIC_ALL_USERS = "all_users";
    private static final String TAG = "DruvioFCM";

    private DruvioFcmManager() {}

    public static void initialize(Context context) {
        createNotificationChannel(context);
        FirebaseMessaging messaging = FirebaseMessaging.getInstance();
        messaging.setAutoInitEnabled(true);
        Log.d(TAG, "FCM initialization started.");
        messaging.getToken()
            .addOnSuccessListener(token -> {
                if (BuildConfig.DEBUG) Log.d(TAG, "FCM registration token: " + token);
                else Log.d(TAG, "FCM registration token is available.");
            })
            .addOnFailureListener(error -> Log.w(TAG, "FCM token generation failed.", error));
        subscribeToAllUsers();
    }

    public static void handleNewToken(String token) {
        if (BuildConfig.DEBUG) Log.d(TAG, "FCM registration token refreshed: " + token);
        else Log.d(TAG, "FCM registration token refreshed.");
        subscribeToAllUsers();
    }

    public static void subscribeToAllUsers() {
        FirebaseMessaging.getInstance().subscribeToTopic(TOPIC_ALL_USERS)
            .addOnSuccessListener(unused -> Log.d(TAG, "Subscribed to FCM topic: " + TOPIC_ALL_USERS))
            .addOnFailureListener(error -> Log.w(TAG, "FCM topic subscription failed: " + TOPIC_ALL_USERS, error));
    }

    public static void createNotificationChannel(Context context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        NotificationChannel channel = new NotificationChannel(
            CHANNEL_ID,
            "Zinoo notifications",
            NotificationManager.IMPORTANCE_DEFAULT
        );
        channel.setDescription("Product notifications from Zinoo");
        channel.enableVibration(false);
        channel.setVibrationPattern(null);
        Uri soundUri = Uri.parse("android.resource://" + context.getPackageName() + "/" + R.raw.zinoo_notification_sound);
        AudioAttributes audioAttributes = new AudioAttributes.Builder()
            .setUsage(AudioAttributes.USAGE_NOTIFICATION)
            .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
            .build();
        channel.setSound(soundUri, audioAttributes);
        NotificationManager manager = context.getSystemService(NotificationManager.class);
        if (manager != null) manager.createNotificationChannel(channel);
    }

    public static String deepLinkFromData(Map<String, String> data) {
        if (data == null) return null;
        String link = firstNonBlank(data.get("deep_link"), data.get("deeplink"), data.get("link"));
        if (link != null && isAllowedDeepLink(link)) return addCampaignId(link, data.get("campaignId"));
        String screen = data.get("screen");
        String campaignId = data.get("campaignId");
        String destination = screen == null && campaignId != null ? "home" : screen;
        return addCampaignId(destination == null ? null : screenDeepLink(destination), campaignId);
    }

    public static String deepLinkFromIntent(Intent intent) {
        if (intent == null) return null;
        String link = firstNonBlank(
            intent.getStringExtra("deep_link"),
            intent.getStringExtra("deeplink"),
            intent.getStringExtra("link")
        );
        if (link != null && isAllowedDeepLink(link)) return link;
        return screenDeepLink(intent.getStringExtra("screen"));
    }

    private static String screenDeepLink(String screen) {
        if (screen == null) return null;
        String normalized = screen.trim().toLowerCase();
        switch (normalized) {
            case "home":
            case "map":
            case "saved":
            case "cashback":
            case "nearby":
            case "support":
                return "druvio://app/" + Uri.encode(normalized);
            default:
                return null;
        }
    }

    private static boolean isAllowedDeepLink(String link) {
        Uri uri = Uri.parse(link);
        String scheme = uri.getScheme();
        return "druvio".equalsIgnoreCase(scheme)
            || "https".equalsIgnoreCase(scheme);
    }

    private static String addCampaignId(String link, String campaignId) {
        if (link == null || campaignId == null || campaignId.trim().isEmpty()) return link;
        Uri uri = Uri.parse(link);
        return uri.buildUpon().appendQueryParameter("campaignId", campaignId.trim()).build().toString();
    }

    private static String firstNonBlank(String... values) {
        for (String value : values) {
            if (value != null && !value.trim().isEmpty()) return value.trim();
        }
        return null;
    }
}
