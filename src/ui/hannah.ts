// Hannah's curled yellow prawn, facing right like the other fish.
export const curl =
  'M-20 1Q-16 -4 -13 3Q-3 10 2 -3Q-2 -16 12 -16Q23 -15 19 -4Q18 0 14 1Q10 13 0 13Q-11 13 -14 7L-20 9Z';
export const prawn = {
  ink: `<path class="p" d="${curl}"/><circle class="k" cx="13" cy="-7" r="2"/><path d="M3 -1L12 2M0 5L5 10"/>`,
  wash: `<path fill="#ffc451" d="${curl}"/>`,
};
export const drop =
  '<path fill="#48ade6" stroke="#216ca5" stroke-width="1" d="M0 -9Q-10 6 -2 8Q10 9 0 -9Z"/>';
export const shower = `<g class="ink" stroke-width="1.6"><path fill="#ffca5d" d="M-56 0Q-62 -6 -43 -10Q-36 -27 -19 -15Q-10 -17 -3 -3Q-21 3 -56 0ZM1 -4Q6 -12 16 -11Q36 -27 45 -12Q59 -9 57 -2Q39 3 1 -4Z"/>
${Array.from({ length: 11 }, (_, i) => `<g transform="translate(${i * 9 - 46} ${9 + ((i * 17) % 37)}) scale(.56)">${drop}</g>`).join('')}</g>`;
