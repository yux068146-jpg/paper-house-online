/* 纸人老宅 · 联机层（GitHub Pages 托管 + PeerJS 免费信令 + WebRTC P2P，房主中继同步） */
(function(){
"use strict";
var PREFIX="zhiren-laozhai-v1-";
var MP={peer:null,hostConn:null,conns:{},players:{},myId:null,isHost:false,room:null,
  role:"escape",started:false,seed:null,ghostId:null,netGhost:null,bodies:{},dead:{},
  lastCatchCheck:{},suppressEndSend:false};
window.__mp=MP;

var css=document.createElement("style");
css.textContent=
"#mpPanel{position:fixed;left:12px;bottom:12px;z-index:60;width:min(320px,calc(100vw - 24px));"+
"background:rgba(10,6,8,.88);border:1px solid rgba(184,30,18,.55);border-radius:10px;padding:12px 14px;"+
"color:#e8ddc9;font-family:'Songti SC','STSong',serif;box-shadow:0 8px 32px rgba(0,0,0,.7);backdrop-filter:blur(4px)}"+
"#mpPanel h3{margin:0 0 8px;font-size:17px;letter-spacing:.35em;color:#f0e3c2}"+
"#mpPanel .row{display:flex;gap:6px;margin:6px 0;flex-wrap:wrap}"+
"#mpPanel input{flex:1;min-width:0;background:#160d10;border:1px solid #5a2a24;color:#e8ddc9;"+
"border-radius:6px;padding:7px 9px;font-size:14px;letter-spacing:.1em}"+
"#mpPanel button{background:#3a0f0c;border:1px solid #8a2018;color:#f0d9c8;border-radius:6px;"+
"padding:7px 12px;font-size:14px;cursor:pointer;letter-spacing:.15em;font-family:inherit}"+
"#mpPanel button:hover{background:#571612}#mpPanel button.sel{background:#8a2018;color:#fff}"+
"#mpPanel button:disabled{opacity:.45;cursor:default}"+
"#mpStatus{font-size:13px;color:#c9a86a;min-height:18px;line-height:1.5;word-break:break-all}"+
"#mpPlayers{font-size:13px;color:#b8a888;line-height:1.7;max-height:96px;overflow:auto}"+
"#mpCode{font-size:22px;letter-spacing:.4em;color:#e8c85a;font-weight:bold}"+
"#mpChip{position:fixed;left:14px;top:calc(58px + env(safe-area-inset-top,0px));z-index:15;"+
"background:rgba(10,6,8,.45);border:1px solid rgba(184,30,18,.35);border-radius:6px;"+
"padding:2px 7px;color:#e8ddc9;font-size:11px;letter-spacing:.08em;opacity:.75;"+
"pointer-events:none;display:none;font-family:'Songti SC',serif}";
document.head.appendChild(css);

var panel=document.createElement("div");panel.id="mpPanel";
panel.innerHTML=
"<h3>联 机 入 宅</h3>"+
"<div class='row'><input id='mpName' maxlength='8' placeholder='你的名字（8字内）'>"+
"<button id='mpRoleE' class='sel'>逃生者</button><button id='mpRoleG'>纸人鬼</button></div>"+
"<div class='row'><button id='mpCreate'>开房间</button>"+
"<input id='mpJoinCode' maxlength='5' placeholder='5位房间码' style='text-transform:uppercase'>"+
"<button id='mpJoin'>加入</button></div>"+
"<div id='mpRoomRow' class='row' style='display:none;align-items:center'>"+
"<span>房间码</span><span id='mpCode'></span><button id='mpCopy'>复制邀请链接</button></div>"+
"<div id='mpPlayers'></div><div id='mpStatus'>开房间把房间码发给朋友，手机电脑都能进（最多5人）。有人扮鬼真人追真人，没人扮鬼AI纸人巡逻。</div>"+
"<div class='row'><button id='mpStart' style='display:none;flex:1'>房主开局 · 推门入宅</button></div>";
document.body.appendChild(panel);
var chip=document.createElement("div");chip.id="mpChip";document.body.appendChild(chip);
function $(id){return document.getElementById(id)}
/* 进游戏后隐藏联机大面板（单人/同屏/联机、暂停、处决、结算都不挡画面和摇杆），
   回到标题/大厅自动恢复；房间小标识只在联机对局中缩小显示。 */
function syncMpUi(){
  var st=window.G?G.state:"title";
  var pd=st==="title"?"":"none";
  if(panel.style.display!==pd)panel.style.display=pd;
  var cd=(MP.inMatch&&(st==="playing"||st==="paused"))?"block":"none";
  if(chip.style.display!==cd)chip.style.display=cd;
  if(st==="title"&&MP.inMatch)MP.inMatch=false;
}
setInterval(syncMpUi,250);
function status(t){$("mpStatus").textContent=t}
function myName(){var n=$("mpName").value.trim();return n||"无名客"}
try{$("mpName").value=localStorage.getItem("zhiren-name")||""}catch(e){}
$("mpRoleE").onclick=function(){MP.role="escape";this.classList.add("sel");$("mpRoleG").classList.remove("sel")};
$("mpRoleG").onclick=function(){MP.role="ghost";this.classList.add("sel");$("mpRoleE").classList.remove("sel")};

function iceConfig(){return{config:{iceServers:[
  {urls:"stun:stun.l.google.com:19302"},{urls:"stun:stun1.l.google.com:19302"},
  {urls:"turn:openrelay.metered.ca:80",username:"openrelayproject",credential:"openrelayproject"},
  {urls:"turn:openrelay.metered.ca:443",username:"openrelayproject",credential:"openrelayproject"}
]}}}
function genCode(){var s="ABCDEFGHJKMNPQRSTUVWXYZ23456789",c="";for(var i=0;i<5;i++)c+=s[Math.floor(Math.random()*s.length)];return c}
function playerListHtml(){
  var ids=Object.keys(MP.players);
  if(!ids.length)return "";
  return ids.map(function(id){var p=MP.players[id];
    return (p.role==="ghost"?"👹 ":"🏮 ")+escapeHtml(p.name)+(id===MP.myId?"（你）":"")+
      (MP.dead[id]?" · 已"+(MP.dead[id]==="escaped"?"逃出":"被抓"):"")}).join("<br>");
}
function escapeHtml(s){return String(s).replace(/[&<>"']/g,function(c){return{"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]})}
function refreshLobby(){
  $("mpPlayers").innerHTML=playerListHtml();
  if(MP.isHost&&!MP.started)$("mpStart").style.display="";
  chip.textContent="房间 "+(MP.room||"")+" · "+Object.keys(MP.players).length+" 人 · "+
    (MP.role==="ghost"?"你扮纸人鬼":"集符 "+(window.G?G.talis:0)+"/5");
}
function sendTo(conn,msg){try{if(conn&&conn.open)conn.send(JSON.stringify(msg))}catch(e){}}
function broadcast(msg,exceptId){
  if(MP.isHost){Object.keys(MP.conns).forEach(function(id){if(id!==exceptId)sendTo(MP.conns[id],msg)})}
  else sendTo(MP.hostConn,msg);
}
function ghostTaken(exceptId){
  return Object.keys(MP.players).some(function(id){return id!==exceptId&&MP.players[id].role==="ghost"});
}

/* ---------- 开房 / 加入 ---------- */
$("mpCreate").onclick=function(){
  if(typeof Peer==="undefined"){status("联机库没加载出来，检查网络后刷新页面。");return}
  try{localStorage.setItem("zhiren-name",myName())}catch(e){}
  var code=genCode();MP.room=code;MP.isHost=true;MP.myId="host";
  status("正在开房间……");
  var peer=new Peer(PREFIX+code,iceConfig());MP.peer=peer;
  peer.on("open",function(){
    MP.players={host:{name:myName(),role:MP.role,x:0,z:0,yaw:0}};
    $("mpRoomRow").style.display="flex";$("mpCode").textContent=code;
    status("房间开好了，把房间码 "+code+" 或邀请链接发给朋友，等人齐点开局。");
    refreshLobby();
  });
  peer.on("connection",function(conn){
    conn.on("data",function(raw){hostOnData(conn,raw)});
    conn.on("close",function(){
      var id=conn.__pid;if(id){delete MP.conns[id];delete MP.players[id];
        broadcast({t:"lobby",players:MP.players});refreshLobby();
        if(window.showHint)showHint("有人离开了老宅",2);}
    });
  });
  peer.on("error",function(err){
    if(err.type==="unavailable-id"){$("mpCreate").click();return}
    status("开房失败："+err.type+"，刷新重试。");
  });
};
$("mpJoin").onclick=function(){
  if(typeof Peer==="undefined"){status("联机库没加载出来，检查网络后刷新页面。");return}
  var code=$("mpJoinCode").value.trim().toUpperCase();
  if(code.length!==5){status("请输入5位房间码。");return}
  try{localStorage.setItem("zhiren-name",myName())}catch(e){}
  MP.room=code;MP.isHost=false;status("正在进房间 "+code+" ……");
  var peer=new Peer(iceConfig());MP.peer=peer;
  peer.on("open",function(){
    var conn=peer.connect(PREFIX+code,{reliable:true});MP.hostConn=conn;
    conn.on("open",function(){sendTo(conn,{t:"hello",name:myName(),role:MP.role})});
    conn.on("data",function(raw){clientOnData(raw)});
    conn.on("close",function(){status("和房主断开了连接。")});
    conn.on("error",function(){status("连接房主失败，确认房间码和房主还开着页面。")});
  });
  peer.on("error",function(err){
    if(err.type==="peer-unavailable")status("房间不存在：确认房间码，或房主还没开房/已关闭页面。");
    else status("加入失败："+err.type);
  });
};
$("mpCopy").onclick=function(){
  var link=location.origin+location.pathname+"?room="+MP.room;
  function done(){status("邀请链接已复制："+link)}
  if(navigator.clipboard&&navigator.clipboard.writeText)navigator.clipboard.writeText(link).then(done,function(){status(link)});
  else status(link);
};
var qsRoom=new URLSearchParams(location.search).get("room");
if(qsRoom){$("mpJoinCode").value=qsRoom.toUpperCase();status("已填入房间码 "+qsRoom.toUpperCase()+"，选好身份点「加入」。")}

/* ---------- 房主收消息 ---------- */
function hostOnData(conn,raw){
  var m;try{m=JSON.parse(raw)}catch(e){return}
  if(m.t==="hello"){
    var ids=Object.keys(MP.players);
    if(ids.length>=5){sendTo(conn,{t:"full"});return}
    var role=m.role;
    if(role==="ghost"&&ghostTaken(null))role="escape";
    var id="p"+Math.random().toString(36).slice(2,8);conn.__pid=id;
    MP.conns[id]=conn;
    MP.players[id]={name:String(m.name||"无名客").slice(0,8),role:role,x:0,z:0,yaw:0};
    sendTo(conn,{t:"welcome",id:id,role:role,players:MP.players,started:MP.started,
      seed:MP.seed,diff:window.G?G.diff:1,ghostId:MP.ghostId});
    broadcast({t:"lobby",players:MP.players},id);
    refreshLobby();
    status(MP.players[id].name+" 进来了（"+(role==="ghost"?"纸人鬼":"逃生者")+"），共 "+Object.keys(MP.players).length+" 人。");
    return;
  }
  var pid=conn.__pid;if(!pid||!MP.players[pid])return;
  if(m.t==="pos"){
    var p=MP.players[pid];p.x=m.x;p.z=m.z;p.yaw=m.yaw;p.hidden=m.hidden;p.lamp=m.lamp;
    if(p.role==="ghost"&&window.GH){GH.x=m.x;GH.z=m.z;GH.yaw=m.yaw+Math.PI;GH.camYaw=m.yaw}
  }else if(m.t==="talis"){
    applyTaken(m.taken);
  }else if(m.t==="doors"){
    applyDoors(m.doors);
  }else if(m.t==="stun"){
    if(window.GH){GH.stunT=Math.max(GH.stunT||0,3.6);GH.state="stunned";GH.dashT=0;GH.windupT=0;GH.grabT=0;
      if(window.spawnStunFx)spawnStunFx();}
  }else if(m.t==="end"){
    MP.dead[pid]=m.result;broadcast({t:"end",id:pid,result:m.result},pid);refreshLobby();checkAllDone();
  }
}
/* ---------- 客人收消息 ---------- */
function clientOnData(raw){
  var m;try{m=JSON.parse(raw)}catch(e){return}
  if(m.t==="welcome"){
    MP.myId=m.id;MP.role=m.role;MP.players=m.players;
    $("mpRoomRow").style.display="flex";$("mpCode").textContent=MP.room;
    status("进房成功，你是"+(m.role==="ghost"?"纸人鬼":"逃生者")+"，等房主开局。");
    refreshLobby();
    if(m.started&&m.seed!=null)beginLocal(m.seed,m.diff,m.ghostId);
  }else if(m.t==="full"){status("房间满了（最多5人）。")}
  else if(m.t==="lobby"){MP.players=m.players;refreshLobby()}
  else if(m.t==="start"){MP.players=m.players;beginLocal(m.seed,m.diff,m.ghostId)}
  else if(m.t==="snap"){applySnap(m)}
  else if(m.t==="caught"){
    if(m.id===MP.myId&&window.G&&G.state==="playing"){
      MP.suppressEndSend=true;endGame(false,true);MP.suppressEndSend=false;
    }
    MP.dead[m.id]="caught";refreshLobby();
  }else if(m.t==="end"){
    MP.dead[m.id]=m.result;refreshLobby();
    if(window.showHint&&MP.players[m.id])showHint(MP.players[m.id].name+(m.result==="escaped"?" 逃出去了！":" 被纸人抓住了"),3);
  }else if(m.t==="alldone"){
    if(window.showHint)showHint(m.text,5);status(m.text);
  }
}
function applyTaken(taken){
  if(!window.pickups||!taken)return;
  var changed=false;
  taken.forEach(function(i){var pk=pickups[i];if(pk&&!pk.taken){pk.taken=true;pk.g.visible=false;changed=true}});
  if(changed&&window.G){
    G.talis=pickups.filter(function(pk){return pk.taken}).length;
    if(window.buildTaliHud)buildTaliHud();
    if(window.updateObjective)updateObjective();
    if(G.talis>=5&&window.openGate&&!window.gateOpen){openGate();
      if(window.showHint)showHint("五符齐聚——朱漆大门开了！向南逃！",3.4);}
  }
}
function applyDoors(doorsState){
  if(!window.doors||!doorsState)return;
  doorsState.forEach(function(open,i){var d=doors[i];
    if(d&&d.open!==open){d.open=open;d.col.disabled=open}});
}
function applySnap(m){
  MP.players=m.players;
  if(MP.role!=="ghost"&&m.ghost)MP.netGhost=m.ghost;
  if(m.ghost&&window.GH){
    GH.stunT=m.ghost.stunT||0;
    if(m.ghost.stunT>0)GH.state="stunned";else if(GH.state==="stunned")GH.state="chase";
  }
  applyTaken(m.taken);applyDoors(m.doors);
  if(m.dead)MP.dead=m.dead;
  refreshLobby();
}

/* ---------- 开局 ---------- */
$("mpStart").onclick=function(){
  if(!MP.isHost)return;
  MP.seed=(Math.random()*1e9)|0;
  MP.ghostId=null;
  Object.keys(MP.players).forEach(function(id){if(MP.players[id].role==="ghost")MP.ghostId=id});
  broadcast({t:"start",seed:MP.seed,diff:G.diff,players:MP.players,ghostId:MP.ghostId});
  beginLocal(MP.seed,G.diff,MP.ghostId);
};
function beginLocal(seed,diff,ghostId){
  MP.started=true;MP.seed=seed;MP.ghostId=ghostId;MP.dead={};
  MP.inMatch=true;panel.style.display="none";chip.style.display="block";
  G.mode="single";G.diff=diff;
  if(window.buildWorld)buildWorld(seed);
  startGame();
  var ids=Object.keys(MP.players),idx=ids.indexOf(MP.myId);
  if(MP.role==="escape"&&idx>0){P.x+=(idx%3-1)*1.3;P.z+=(Math.floor(idx/3))*1.1}
  if(MP.role==="ghost"){P.x=GH.x;P.z=GH.z;P.yaw=GH.camYaw||Math.PI;
    if(window.showHint)showHint("你就是纸人——WASD移动，鼠标转向，回车扑袭，抓住所有逃生者！",4);}
  else if(window.showHint)showHint(ghostId?"真人纸人在宅子里……集齐五符逃出去！":"集齐五道镇宅符，带队友逃出大门",3.4);
  refreshLobby();
}

/* ---------- 挂接游戏逻辑 ---------- */
var origGhostAI=window.updateGhostAI,origCheckCatch=window.checkCatch,
    origEndGame=window.endGame,origUseStun=window.useStun,origInteract=window.interact;
window.updateGhostAI=function(dt){
  if(!MP.started){origGhostAI(dt);return}
  if(MP.role==="ghost"){
    keys.ArrowUp=!!keys.KeyW;keys.ArrowDown=!!keys.KeyS;
    keys.ArrowLeft=!!keys.KeyA;keys.ArrowRight=!!keys.KeyD;
    if(keys.Enter&&window.ghostLunge)ghostLunge();
    updateGhostHuman(dt);
    P.x=GH.x;P.z=GH.z;P.yaw=GH.camYaw;P.hidden=false;
    G.sanity=100;G.oil=100;G.stamina=100;
    return;
  }
  if(MP.isHost&&!MP.ghostId){origGhostAI(dt);return}   // AI纸人由房主模拟
  if(MP.netGhost){var k=Math.min(1,dt*7);
    GH.x+=(MP.netGhost.x-GH.x)*k;GH.z+=(MP.netGhost.z-GH.z)*k;
    GH.yaw=MP.netGhost.yaw+Math.PI;GH.camYaw=MP.netGhost.yaw;}
};
window.checkCatch=function(dt){
  if(MP.started&&MP.role==="ghost")return;
  origCheckCatch(dt);
};
window.endGame=function(win,byGhost){
  var wasPlaying=window.G&&G.state==="playing";
  origEndGame(win,byGhost);
  if(MP.started&&wasPlaying&&!MP.suppressEndSend){
    var result=win?"escaped":"caught";MP.dead[MP.myId]=result;
    if(MP.isHost){broadcast({t:"end",id:MP.myId,result:result});checkAllDone()}
    else broadcast({t:"end",result:result});
    refreshLobby();
  }
};
window.useStun=function(){
  origUseStun();
  if(MP.started&&MP.role!=="ghost"&&window.GH&&GH.stunT>0&&!MP.isHost)broadcast({t:"stun"});
};
window.interact=function(){
  origInteract();
  if(MP.started&&window.doors){
    var ds=doors.map(function(d){return d.open});
    if(MP.isHost){}else broadcast({t:"doors",doors:ds});
  }
};
function checkAllDone(){
  if(!MP.isHost||!MP.started)return;
  var esc=Object.keys(MP.players).filter(function(id){return MP.players[id].role==="escape"});
  if(!esc.length)return;
  if(esc.every(function(id){return MP.dead[id]})){
    var anyEsc=esc.some(function(id){return MP.dead[id]==="escaped"});
    var text=anyEsc?"有人逃出了老宅——这一局结束":"纸人把所有人都留下了——这一局结束";
    broadcast({t:"alldone",text:text});
    if(window.showHint)showHint(text,5);
  }
}

/* ---------- 远程玩家身体 ---------- */
function makeNameSprite(name){
  var cv=document.createElement("canvas");cv.width=256;cv.height=64;
  var x=cv.getContext("2d");x.font="bold 34px 'Songti SC',serif";x.textAlign="center";
  x.shadowColor="#000";x.shadowBlur=6;x.fillStyle="#f0e3c2";x.fillText(name,128,42);
  var sp=new THREE.Sprite(new THREE.SpriteMaterial({map:new THREE.CanvasTexture(cv),transparent:true,depthTest:false}));
  sp.scale.set(1.7,0.43,1);sp.position.y=2.35;return sp;
}
function syncBodies(){
  if(!window.scene||typeof THREE==="undefined")return;
  Object.keys(MP.players).forEach(function(id){
    var p=MP.players[id];
    if(id===MP.myId||p.role==="ghost"||MP.dead[id]){
      if(MP.bodies[id]){scene.remove(MP.bodies[id]);delete MP.bodies[id]}return;
    }
    if(!MP.bodies[id]&&window.makePlayerBody){
      var b=makePlayerBody();
      b.traverse(function(o){o.layers.set(0)});
      var lamp=new THREE.PointLight(0xff8f3e,7,8,2);lamp.position.set(0.35,1.25,0.25);b.add(lamp);
      b.add(makeNameSprite(p.name));
      b.position.set(p.x||0,0,p.z||0);scene.add(b);MP.bodies[id]=b;
    }
    var body=MP.bodies[id];
    if(body&&typeof p.x==="number"){
      body.position.x+=(p.x-body.position.x)*0.35;
      body.position.z+=(p.z-body.position.z)*0.35;
      body.rotation.y=(p.yaw||0)+Math.PI;
      body.visible=!p.hidden;
    }
  });
  Object.keys(MP.bodies).forEach(function(id){
    if(!MP.players[id]){scene.remove(MP.bodies[id]);delete MP.bodies[id]}
  });
}

/* ---------- 同步循环 ---------- */
setInterval(function(){
  if(!MP.started||!window.G)return;
  if(G.state==="playing"||G.state==="caught"||G.state==="won"){
    var me=MP.players[MP.myId];
    var px=MP.role==="ghost"?GH.x:P.x,pz=MP.role==="ghost"?GH.z:P.z;
    var pyaw=MP.role==="ghost"?(GH.camYaw||0):P.yaw;
    if(me){me.x=px;me.z=pz;me.yaw=pyaw;me.hidden=!!P.hidden;me.lamp=!!G.lampOn}
    if(!MP.isHost)broadcast({t:"pos",x:px,z:pz,yaw:pyaw,hidden:!!P.hidden,lamp:!!G.lampOn});
    if(MP.role==="escape"&&window.pickups&&!MP.isHost){
      var taken=[];pickups.forEach(function(pk,i){if(pk.taken)taken.push(i)});
      if(taken.length)broadcast({t:"talis",taken:taken});
    }
  }
  if(MP.isHost){
    if(MP.ghostId&&window.GH&&GH.stunT>0)GH.stunT=Math.max(0,GH.stunT-0.11);
    // 房主判定纸人抓远程逃生者
    if(window.GH&&GH.stunT<=0){
      Object.keys(MP.players).forEach(function(id){
        var p=MP.players[id];
        if(id===MP.myId||p.role!=="escape"||MP.dead[id]||p.hidden)return;
        var dx=p.x-GH.x,dz=p.z-GH.z;
        if(dx*dx+dz*dz<1.25){
          var now=Date.now();
          if(!MP.lastCatchCheck[id])MP.lastCatchCheck[id]=now;
          else if(now-MP.lastCatchCheck[id]>340){
            MP.dead[id]="caught";delete MP.lastCatchCheck[id];
            sendTo(MP.conns[id],{t:"caught",id:id});
            broadcast({t:"end",id:id,result:"caught"},id);
            if(window.showHint)showHint(p.name+" 被纸人抓住了",3);
            refreshLobby();checkAllDone();
          }
        }else delete MP.lastCatchCheck[id];
      });
    }
    var takenIdx=[];if(window.pickups)pickups.forEach(function(pk,i){if(pk.taken)takenIdx.push(i)});
    broadcast({t:"snap",players:MP.players,
      ghost:window.GH?{x:GH.x,z:GH.z,yaw:GH.camYaw||0,stunT:GH.stunT||0}:null,
      taken:takenIdx,
      doors:window.doors?doors.map(function(d){return d.open}):[],
      dead:MP.dead});
  }
  syncBodies();
},110);

/* 标题页说明更新 */
var note=document.querySelector(".netNote");
if(note)note.innerHTML="<b>联机版：</b>左下角开房间，把5位房间码或邀请链接发给朋友，"+
  "手机电脑都能进同一座老宅（最多5人）。可选逃生者或纸人鬼——有人扮鬼真人追真人，"+
  "没人扮鬼时AI纸人巡逻。单人/同屏双人照常可玩。";
})();
