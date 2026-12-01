export const KEYS = [
  ['j or right arrow', 'Next report'], ['k or left arrow', 'Previous report'], ['b', 'Save this report'], ['h', 'Your pen on or off'],
  ['1 2 3 4', 'Key points, Prelims, Mains, My notes'], ['n', 'Write a note'], ['l', 'Listen'], ['f', 'Focus'],
  ['[  and  ]', 'Smaller / larger text'], ['/', 'Search the papers'], ['ctrl + f', 'Find in this report'], ['?', 'This list'], ['Esc', 'Close'],
];
export default function KeysDialog({ onClose }) {
  return (
    <div className="modal-bg" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <h3>Keyboard shortcuts</h3>
        <table className="keys">
          <tbody>{KEYS.map(([k, v]) => <tr key={k}><td><kbd>{k}</kbd></td><td>{v}</td></tr>)}</tbody>
        </table>
        <button className="btn" onClick={onClose}>Close</button>
      </div>
    </div>
  );
}
