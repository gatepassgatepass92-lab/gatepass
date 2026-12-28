import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  BackHandler,
  Linking,
  Modal,
  PermissionsAndroid,
  Platform,
  SafeAreaView,
  StatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { WebView } from 'react-native-webview';

const APP_URL = 'https://gatepassgatepass92-lab.github.io/gatepass/frontend/';
const CURRENT_VERSION_CODE = 3;

export default function App() {
  const webViewRef = useRef(null);
  const [canGoBack, setCanGoBack] = useState(false);
  const [ready, setReady] = useState(Platform.OS !== 'android');
  const [updateInfo, setUpdateInfo] = useState(null);

  useEffect(() => {
    async function requestPermissions() {
      if (Platform.OS === 'android') {
        try {
          await PermissionsAndroid.requestMultiple([
            PermissionsAndroid.PERMISSIONS.CAMERA,
            PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION,
            PermissionsAndroid.PERMISSIONS.ACCESS_COARSE_LOCATION,
          ]);
        } catch (e) {
          console.warn('Permission request error:', e);
        } finally {
          setReady(true);
        }
      }
    }
    requestPermissions();
  }, []);

  useEffect(() => {
    async function checkUpdate() {
      try {
        const res = await fetch(`https://script.google.com/macros/s/AKfycbwUTvULY4AKNcI2htaTBgdQmXxyxLQGErakEZFMQz19ZKr3dJDx4wzoDzhUdDi6Fg4/exec?route=app-version&t=${Date.now()}`);
        if (!res.ok) return;
        const data = await res.json();
        if (data && Number(data.versionCode) > CURRENT_VERSION_CODE && data.apkUrl) {
          setUpdateInfo(data);
        }
      } catch (_) {}
    }
    checkUpdate();
  }, []);

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (canGoBack && webViewRef.current) {
        webViewRef.current.goBack();
        return true;
      }
      return false;
    });
    return () => sub.remove();
  }, [canGoBack]);

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar backgroundColor="#151238" barStyle="light-content" />
      {!ready ? (
        <View style={styles.loader}>
          <ActivityIndicator size="large" color="#1b1846" />
        </View>
      ) : (
        <WebView
          ref={webViewRef}
          source={{ uri: APP_URL }}
          style={styles.webview}
          javaScriptEnabled
          domStorageEnabled
          geolocationEnabled
          allowsInlineMediaPlayback
          mediaPlaybackRequiresUserAction={false}
          allowFileAccess
          cacheEnabled={false}
          startInLoadingState
          renderLoading={() => (
            <View style={styles.loader}>
              <ActivityIndicator size="large" color="#1b1846" />
            </View>
          )}
          onNavigationStateChange={(nav) => setCanGoBack(nav.canGoBack)}
          onPermissionRequest={(event) => {
            if (event && typeof event.grant === 'function') {
              event.grant(event.resources);
            }
          }}
        />
      )}

      <Modal visible={!!updateInfo} transparent animationType="fade">
        <View style={styles.modalBg}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Update Available (v{updateInfo?.version})</Text>
            <Text style={styles.modalBody}>
              {updateInfo?.notes || 'A new version of GatePass is ready. Tap Update to install without uninstalling.'}
            </Text>
            <View style={styles.modalActions}>
              <TouchableOpacity style={styles.laterBtn} onPress={() => setUpdateInfo(null)}>
                <Text style={styles.laterTxt}>Later</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.updateBtn}
                onPress={() => {
                  if (updateInfo?.apkUrl) Linking.openURL(updateInfo.apkUrl);
                  setUpdateInfo(null);
                }}
              >
                <Text style={styles.updateTxt}>Update Now</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#151238' },
  webview: { flex: 1, backgroundColor: '#f6f7fb' },
  loader: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#f6f7fb',
  },
  modalBg: {
    flex: 1,
    backgroundColor: 'rgba(21,18,56,0.72)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
  },
  modalCard: {
    width: '100%',
    maxWidth: 360,
    backgroundColor: '#fff',
    borderRadius: 16,
    padding: 20,
    borderWidth: 2,
    borderColor: '#f4b43a',
  },
  modalTitle: { fontSize: 18, fontWeight: '700', color: '#1b1846', marginBottom: 8 },
  modalBody: { fontSize: 14, color: '#4a4e6d', marginBottom: 16, lineHeight: 20 },
  modalActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 10 },
  laterBtn: { paddingVertical: 10, paddingHorizontal: 16, borderRadius: 10, backgroundColor: '#eef0f7' },
  laterTxt: { color: '#1b1846', fontWeight: '600' },
  updateBtn: { paddingVertical: 10, paddingHorizontal: 18, borderRadius: 10, backgroundColor: '#f4b43a' },
  updateTxt: { color: '#151238', fontWeight: '700' },
});
