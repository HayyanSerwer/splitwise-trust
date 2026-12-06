package app.hisaab.android;

import org.junit.Test;
import static org.junit.Assert.*;

public class NavigationPolicyTest {
    private final NavigationPolicy policy = new NavigationPolicy("https://splitwise-trust.vercel.app/");

    @Test public void acceptsProductionPagesAndDiscordSignIn() {
        assertTrue(policy.isApp("https://splitwise-trust.vercel.app/g/123/456"));
        assertTrue(policy.isApp("https://splitwise-trust.vercel.app:443/api/auth/callback?code=abc&state=def"));
        assertTrue(policy.isDiscord("https://discord.com/oauth2/authorize?client_id=123"));
        assertTrue(policy.isDiscord("https://discord.com/login"));
        assertFalse(policy.isInternal("https://discord.com/login"));
        assertTrue(policy.isLogin("https://splitwise-trust.vercel.app/api/auth/login"));
        assertFalse(policy.isLogin("https://evil.test/api/auth/login"));
        assertFalse(policy.isLogin("https://splitwise-trust.vercel.app/api/auth/callback"));
    }

    @Test public void rejectsLookalikeHostsAndUserInfo() {
        assertFalse(policy.isInternal("https://splitwise-trust.vercel.app.evil.test/"));
        assertFalse(policy.isInternal("https://discord.com.evil.test/login"));
        assertFalse(policy.isInternal("https://discord.com@evil.test/"));
        assertFalse(policy.isInternal("https://evil.test@discord.com/"));
        assertFalse(policy.isInternal("https://evil.test/"));
    }

    @Test public void rejectsInsecureOriginsAndUnexpectedPorts() {
        assertFalse(policy.isInternal("http://splitwise-trust.vercel.app/"));
        assertFalse(policy.isInternal("https://discord.com:8443/login"));
        assertFalse(policy.isInternal("file:///etc/passwd"));
        assertFalse(policy.isInternal("javascript:alert(1)"));
        assertFalse(policy.isInternal(null));
        assertFalse(policy.isInternal("not a url"));
    }

    @Test public void onlySafeSchemesMayLeaveTheApp() {
        assertTrue(policy.isExternal("https://support.discord.com/"));
        assertTrue(policy.isExternal("mailto:help@example.com"));
        assertTrue(policy.isExternal("tel:+49123456789"));
        assertFalse(policy.isExternal("intent://evil/#Intent;end"));
        assertFalse(policy.isExternal("javascript:alert(1)"));
        assertFalse(policy.isExternal("file:///sdcard/private"));
        assertFalse(policy.isExternal("content://private"));
        assertFalse(policy.isExternal("https://discord.com@evil.test/"));
        assertFalse(policy.isExternal(null));
    }
}
