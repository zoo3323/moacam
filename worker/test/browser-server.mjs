// 브라우저 테스트(playwright)용 서버. 웹 화면이 Firebase 로그인으로 바뀐 뒤에 테스트도 함께 고친다.
import { startServer } from '../node.mjs';
const service = await startServer({ databasePath: ':memory:', publicUrl: 'http://localhost:8123', test: true, iceServers: async () => [], verifyToken: async () => { throw Object.assign(new Error('시험 로그인 미구성'), { status: 401 }); } });
service.server.listen(8123, '127.0.0.1');
process.on('SIGTERM', () => service.close().then(() => process.exit(0)));
