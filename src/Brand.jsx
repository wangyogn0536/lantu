import React from 'react'

// The same narrow technical lettering is used at three sizes, in both themes.
export function Wordmark() {
  return <svg className="wordmark" viewBox="0 0 374 52" fill="currentColor" aria-label="Blueprint 蓝图" role="img">
    <path fillRule="evenodd" d="M2 0h30q10 0 10 10v6q0 8-7 9 7 2 7 9v7q0 11-11 11H10Q0 52 0 42V2Q0 0 2 0Zm6 8v14h22q4 0 4-5v-5q0-4-4-4Zm0 21v11q0 4 4 4h18q4 0 4-4v-7q0-4-4-4Z"/>
    <path d="M46 0h8v39q0 5 5 5h19v8H57Q46 52 46 41ZM81 0h8v39q0 5 5 5h17q5 0 5-5V0h8v40q0 12-12 12H93Q81 52 81 40ZM161 0v8h-20q-5 0-5 5v9h25v8h-25v9q0 5 5 5h20v8h-22q-11 0-11-11V11q0-11 11-11Z"/>
    <path d="M165 0h31q12 0 12 11v10q0 12-12 12h-18q-5 0-5 5v14h-8V36q0-11 11-11h19q5 0 5-5v-7q0-5-5-5h-22v14h-8Z"/>
    <path fillRule="evenodd" d="M212 0h30q12 0 12 12v7q0 11-11 11h-2l15 22h-10l-15-22h-11v22h-8Zm8 8v14h21q5 0 5-5v-4q0-5-5-5Z"/>
    <path d="M259 0h32v8h-12v36h12v8h-32v-8h12V8h-12ZM295 52V0h9q12 0 12 12v27q0 5 6 5h3V0h8v52h-12q-13 0-13-12V13q0-5-5-5v44ZM337 0h37v8h-15v31q0 5 5 5h4v8h-6q-11 0-11-11V8h-14Z"/>
  </svg>
}

export function Emblem() {
  return <svg className="emblem" width="22" height="22" viewBox="0 0 22 22" fill="none" aria-hidden="true">
    <path d="M5.5 5.5h8l2 2v9h-9v-11m-4 3h4m-4 5h4m6-5h6m-6 5h6" stroke="currentColor" strokeWidth="1.45" strokeLinejoin="round"/>
  </svg>
}

export function Frame() {
  return <span className="frame" aria-hidden="true">{[0,1,2,3].map(i=>
    <svg key={i} width="20" height="18" viewBox="0 0 20 18"><path d="M1 17A17 17 0 0 1 18 1v9h-7v7Z" stroke="currentColor" fill="none"/></svg>)}</span>
}

// Original Figma layers use positions relative to their source frame.
const dog = [
  ['FarRearLeg',25.38,37.86],['FarFrontLeg',67.92,42.13],
  ['BodyHiddenFramework',36,25.25],['BodyShell',34.64,23.56],['HeadAndNeck',82.67,29.83],
  ['NearRearHip',42.25,39.75],['NearRearLeg',18.4,44.45],['NearFrontHip',73.22,44.15],
  ['NearFrontLeg',76.17,48.98],['RearServiceLoop',31.47,29.83]
]
const arm = [
  ['MountingBase',27.75,75.59],['AxisOneTurntable',34,75],['ShoulderPedestal',35,60.99],
  ['AxisTwoShoulder',33.8,59.67],['LowerArm',26.5,49.12],['AxisThreeElbow',21.08,40.17],
  ['UpperArm',30,21.31],['AxisFourForearm',47.94,21.92],['AxisFiveWrist',58.74,29.27],
  ['AxisSixToolFlange',69.18,39.73],['TwoFingerGripper',72.25,40.88],['JointCable',36.74,32.83]
]

export function LineArt({robotArm=false}) {
  return <div className={robotArm?'arm-art':'dog-art'} aria-hidden="true">
    {(robotArm?arm:dog).map(([name,left,top])=><img key={name} alt=""
      style={{left:left+'%',top:top+'%'}} src={'/blueprint/home-'+name+'.svg'}/>)}
  </div>
}
