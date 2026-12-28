import {createVoxelFarWorkerTask} from './voxel-far-worker-task.js'
const process=createVoxelFarWorkerTask()
self.addEventListener('message',event=>{const r=process(event.data);self.postMessage(r.message,r.transfer)})
