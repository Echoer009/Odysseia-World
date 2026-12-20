import {districts,isDistrict} from './geography.js'
export const maps={...districts,home:'小类的家','01':'风之原野','04':'向日葵花海','25':'圣诞广场',lake:'银河镜湖',starry:'星月夜',grove:'雪林郊外'}
export const isDay=id=>id==='01'||id==='04'
export function mapId(value){if(value==='11')return 'lake';if(value==='13')return 'home';return Object.hasOwn(maps,value)?value:'25'}

// The season and the time of day are independent. Preserve each opening look.
export function nightFor(map,period){
 return map==='starry'||(period==='night'||(period!=='day'&&!isDay(map)&&!isDistrict(map)))
}

// Home footprint: centre and half extents, in world coordinates. Construction,
// navigation and future activity destinations use the same furniture keys.
export const rooms={
 bath:[-400,-78,-270,106],bedroom:[-270,-143,-100,132],
 living:[-100,-174,100,146],kitchen:[100,-112,270,146],
 entry:[-205,132,-24,201],balcony:[32,146,241,232],garden:[-400,232,270,395]
}
export const furnishing={
 bed:[-206,-64,35,52],nightstand:[-149,-95,12,13],desk:[-158,97,34,13],
 stool:[-182,69,10,8],fern:[-250,102,9,10],wardrobe:[-245,51,15,28],
 shelf:[-75,-148,16,11],sofa:[-27,-87,44,18],lamp:[-83,-83,7,7],
 hearth:[52,-158,24,15],tree:[77,-84,11,10],table:[-12,-25,23,13],
 piano:[-53,131,34,16],pianoBench:[-53,99,17,6],cushion:[62,61,14,12],record:[72,117,20,13],
 counter:[153,-95,43,14],fridge:[246,-94,14,15],oven:[250,-41,13,24],
 dining:[190,49,25,19],westSeat:[153,49,9,10],eastSeat:[227,49,9,10],
 planter:[246,113,10,9],pantry:[210,-94,11,14],
 tub:[-355,-44,33,20],basin:[-298,-53,16,13],toilet:[-372,49,13,18],wash:[-304,78,16,15],
 bench:[-156,176,28,10],rack:[-55,172,9,9],
 pondSeat:[-253,144,20,6],gardenSeat:[-383,305,6,21],
 apple:[-343,266,9,9],pear:[-59,263,9,9],well:[-24,345,18,17],beds:[218,329,24,43],
 chair:[74,193,17,15],tea:[114,198,11,11],flowers:[211,199,14,18]
}
export const partitions=[[-270,-50,3,29],[-270,78,3,29],[-100,-96,3,49],[-100,101,3,31],
 [100,-72,3,40],[100,111,3,35],[-181,132,24,3],[-61,146,37,3],
 [60,146,28,3],[195,146,46,3],[86,232,54,2],[214,232,27,2]]
export const activitySpots={
 bed:{x:-161,z:-42},desk:{x:-182,z:51},sofa:{x:-40,z:-60},
 hearth:{x:45,z:-121},counter:{x:157,z:-59},dining:{x:154,z:29},
 stove:{x:226,z:-52},bath:{x:-348,z:-11},sink:{x:-303,z:-24},balcony:{x:151,z:206},garden:{x:181,z:188},
 records:{x:62,z:92},books:{x:-57,z:-125},entry:{x:-114,z:165},
 piano:{x:-53,z:80},bench:{x:-155,z:155},chair:{x:74,z:219},
 lounge:{x:35,z:9},window:{x:-12,z:-144}
}

// Exterior wall segments, including the two sides of the open entry threshold.
export const courtWalls=[[-335,108,65,2],[-270,119,3,13],[-237.5,134,32.5,2],[-205,167,3,35],
 [-168,202,37,2],[-57,202,33,2],[-24,174,3,28],[4,148,28,2],[255.5,148,14.5,2],
 [33,189,2,43],[240,189,2,43]]
