import fs from 'fs';
import path from 'path';

const adminPassword = process.env.PNTECH_ADMIN_PASSWORD;
if (!adminPassword) throw new Error('PNTECH_ADMIN_PASSWORD is required');

const BE_URL = 'http://localhost:3002/api/v1';

function maskToken(token: string | null | undefined): string {
  if (!token) return 'null';
  if (token === 'dummy') return 'dummy';
  return token.substring(0, 10) + '...[MASKED]...' + token.substring(token.length - 6);
}

function sanitizeBody(body: any): any {
  if (!body) return body;
  const clone = JSON.parse(JSON.stringify(body));
  if (clone.data && clone.data.accessToken) {
    clone.data.accessToken = maskToken(clone.data.accessToken);
  }
  if (clone.accessToken) {
    clone.accessToken = maskToken(clone.accessToken);
  }
  return clone;
}

async function run() {
  console.log('========================================================================');
  console.log('BẮT ĐẦU KIỂM TRA BẢO MẬT ACCESS TOKEN GUARD VÀ ROLES GUARD');
  console.log('========================================================================\n');

  const adminTargetUrl = `${BE_URL}/storage/upload-multiple`;

  // -------------------------------------------------------------
  // Test 1: Bearer dummy -> 401
  // -------------------------------------------------------------
  console.log('--- TEST 1: Request mang Bearer dummy ---');
  console.log(`Request: POST ${adminTargetUrl}`);
  console.log(`Headers: { Authorization: "Bearer dummy" }`);
  const res1 = await fetch(adminTargetUrl, {
    method: 'POST',
    headers: {
      Authorization: 'Bearer dummy',
    },
  });
  const body1 = await res1.json();
  console.log(`Response Status: ${res1.status}`);
  console.log(`Response Body:`, JSON.stringify(body1, null, 2));
  if (res1.status === 401 && body1.code === 'AUTH_UNAUTHORIZED') {
    console.log('-> PASS TEST 1: Bearer dummy bị từ chối 401 AUTH_UNAUTHORIZED\n');
  } else {
    throw new Error(`FAIL TEST 1: Expected 401, got ${res1.status}`);
  }

  // -------------------------------------------------------------
  // Test 2: Không token -> 401
  // -------------------------------------------------------------
  console.log('--- TEST 2: Request không có token ---');
  console.log(`Request: POST ${adminTargetUrl}`);
  console.log(`Headers: {}`);
  const res2 = await fetch(adminTargetUrl, {
    method: 'POST',
  });
  const body2 = await res2.json();
  console.log(`Response Status: ${res2.status}`);
  console.log(`Response Body:`, JSON.stringify(body2, null, 2));
  if (res2.status === 401 && body2.code === 'AUTH_UNAUTHORIZED') {
    console.log('-> PASS TEST 2: Request không có token bị từ chối 401 AUTH_UNAUTHORIZED\n');
  } else {
    throw new Error(`FAIL TEST 2: Expected 401, got ${res2.status}`);
  }

  // -------------------------------------------------------------
  // Test 3: Token USER hợp lệ -> 403
  // -------------------------------------------------------------
  console.log('--- TEST 3: Request với Token USER (CUSTOMER) hợp lệ ---');
  // Register or login a test user
  const userEmail = `sec_user_${Date.now()}@example.com`;
  const userPassword = 'UserPass123!';
  const userPhone = `09${Math.floor(10000000 + Math.random() * 90000000)}`;

  const regRes = await fetch(`${BE_URL}/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      fullName: 'Security Test Customer',
      email: userEmail,
      password: userPassword,
      phone: userPhone,
    }),
  });
  if (!regRes.ok) {
    throw new Error(`Register customer failed: ${regRes.status} ${await regRes.text()}`);
  }

  const userLoginRes = await fetch(`${BE_URL}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: userEmail, password: userPassword }),
  });
  if (!userLoginRes.ok) {
    throw new Error(`Login customer failed: ${userLoginRes.status} ${await userLoginRes.text()}`);
  }
  const userLoginData = await userLoginRes.json();
  const userAccessToken = userLoginData.data?.accessToken || userLoginData.accessToken;

  console.log(`Request: POST ${adminTargetUrl}`);
  console.log(`Headers: { Authorization: "Bearer ${maskToken(userAccessToken)}" } (Role: CUSTOMER)`);
  const res3 = await fetch(adminTargetUrl, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${userAccessToken}`,
    },
  });
  const body3 = await res3.json();
  console.log(`Response Status: ${res3.status}`);
  console.log(`Response Body:`, JSON.stringify(body3, null, 2));
  if (res3.status === 403 && body3.code === 'AUTH_FORBIDDEN') {
    console.log('-> PASS TEST 3: User token bị từ chối 403 AUTH_FORBIDDEN bởi RolesGuard\n');
  } else {
    throw new Error(`FAIL TEST 3: Expected 403, got ${res3.status}`);
  }

  // -------------------------------------------------------------
  // Test 4: Token ADMIN hợp lệ -> Thành công (bao gồm upload ảnh)
  // -------------------------------------------------------------
  console.log('--- TEST 4: Request với Token ADMIN hợp lệ (Upload ảnh) ---');
  const adminLoginRes = await fetch(`${BE_URL}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'admin@vnxtech.vn', password: adminPassword }),
  });
  if (!adminLoginRes.ok) {
    throw new Error(`Login admin failed: ${adminLoginRes.status} ${await adminLoginRes.text()}`);
  }
  const setCookie = adminLoginRes.headers.get('set-cookie');
  const adminLoginData = await adminLoginRes.json();
  const adminAccessToken = adminLoginData.data?.accessToken || adminLoginData.accessToken;

  // Create a 1x1 transparent PNG file buffer for upload test
  const samplePngBase64 =
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
  const fileBuffer = Buffer.from(samplePngBase64, 'base64');
  const tempFilePath = path.join(__dirname, 'test-upload-sample.png');
  fs.writeFileSync(tempFilePath, fileBuffer);

  const formData = new FormData();
  const blob = new Blob([fileBuffer], { type: 'image/png' });
  formData.append('files', blob, 'test-upload-sample.png');
  formData.append('folder', 'products');

  console.log(`Request: POST ${adminTargetUrl}`);
  console.log(`Headers: { Authorization: "Bearer ${maskToken(adminAccessToken)}" } (Role: ADMIN)`);
  console.log(`Body: FormData with files=[test-upload-sample.png], folder="products"`);

  const res4 = await fetch(adminTargetUrl, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${adminAccessToken}`,
    },
    body: formData,
  });
  const body4 = await res4.json();
  console.log(`Response Status: ${res4.status}`);
  console.log(`Response Body:`, JSON.stringify(body4, null, 2));

  if (res4.status === 201 || res4.status === 200) {
    console.log('-> PASS TEST 4: Admin upload ảnh thành công với HTTP 200/201\n');
  } else {
    throw new Error(`FAIL TEST 4: Expected 200/201, got ${res4.status}`);
  }

  // Clean up temp file
  if (fs.existsSync(tempFilePath)) fs.unlinkSync(tempFilePath);

  // -------------------------------------------------------------
  // Test 5: Token ADMIN có session đã revoke -> 401
  // -------------------------------------------------------------
  console.log('--- TEST 5: Request với Token ADMIN nhưng session đã revoke ---');
  // Log out using the cookie received from login to revoke the session
  console.log(`Action: Calling POST ${BE_URL}/auth/logout with refreshToken cookie`);
  const logoutRes = await fetch(`${BE_URL}/auth/logout`, {
    method: 'POST',
    headers: {
      Cookie: setCookie || '',
    },
  });
  console.log(`Logout Response Status: ${logoutRes.status}`);

  // Now try to access the Admin API with the previous adminAccessToken
  console.log(`Request: POST ${adminTargetUrl}`);
  console.log(`Headers: { Authorization: "Bearer ${maskToken(adminAccessToken)}" } (Session revoked)`);
  const res5 = await fetch(adminTargetUrl, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${adminAccessToken}`,
    },
  });
  const body5 = await res5.json();
  console.log(`Response Status: ${res5.status}`);
  console.log(`Response Body:`, JSON.stringify(body5, null, 2));

  if (res5.status === 401 && body5.code === 'AUTH_UNAUTHORIZED') {
    console.log('-> PASS TEST 5: Admin token với session đã revoke bị từ chối 401 AUTH_UNAUTHORIZED\n');
  } else {
    throw new Error(`FAIL TEST 5: Expected 401, got ${res5.status}`);
  }

  console.log('========================================================================');
  console.log('TẤT CẢ 5/5 CA KIỂM THỬ BẢO MẬT ĐÃ ĐẠT CHUẨN XÁC MINH');
  console.log('========================================================================');
}

run().catch((err) => {
  console.error('LỖI KIỂM THỬ:', err);
  process.exit(1);
});
