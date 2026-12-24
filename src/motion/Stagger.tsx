import React from 'react';

import { Enter, type EnterFrom } from './Enter';

/** Brings each child in one after another. */
export function Stagger({ children, from = 'below', step = 55, delay = 0 }: {
  children: React.ReactNode;
  from?: EnterFrom;
  step?: number;
  delay?: number;
}) {
  return React.Children.toArray(children).map((child, index) => (
    <Enter key={React.isValidElement(child) ? child.key : index} index={index} step={step} delay={delay} from={from}>
      {child}
    </Enter>
  ));
}
