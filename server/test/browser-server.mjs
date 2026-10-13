import {createApplication} from '../app.mjs';
const service=createApplication({databasePath:':memory:',publicUrl:'http://localhost:8123',test:true,stunUrl:''});
service.server.listen(8123,'127.0.0.1');
process.on('SIGTERM',()=>service.close().then(()=>process.exit(0)));
