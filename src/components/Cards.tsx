import { useState } from "react";
import { X, Plus, Delete } from "lucide-react";
import { type Card, DECK, RANKS, SUITS, suit } from "../core/cards";

export function PlayingCard({
  card,
  onClick,
  small = false,
  label = "选牌",
}: {
  card: Card | null;
  onClick?: () => void;
  small?: boolean;
  label?: string;
}) {
  const content =
    card === null ? (
      <Plus size={small ? 13 : 20} />
    ) : (
      <>
        <span>{RANKS[card % 13]}</span>
        <span className="card-suit">{SUITS[suit(card)]}</span>
      </>
    );
  const cls =
    "playing-card " +
    (small ? "small " : "") +
    (card === null ? "empty" : suit(card) % 2 ? "red" : "black");
  return onClick ? (
    <button
      type="button"
      className={cls}
      onClick={onClick}
      aria-label={card === null ? label : RANKS[card % 13] + SUITS[suit(card)]}
    >
      {content}
    </button>
  ) : (
    <div className={cls}>{content}</div>
  );
}
export function CardSlots({
  cards,
  onChange,
  used,
  title,
  small = false,
  pauseAt,
}: {
  pauseAt?: number;
  cards: (Card | null)[];
  onChange: (cards: (Card | null)[]) => void;
  used: Card[];
  title: string;
  small?: boolean;
}) {
  const [index, setIndex] = useState<number | null>(null);
  function select(card: Card | null) {
    if (index === null) return;
    const next = [...cards];
    next[index] = card;
    onChange(next);
    const empty = next.findIndex((c, i) => i > index && c === null);
    setIndex(card !== null && empty >= 0 && empty !== pauseAt ? empty : null);
  }
  return (
    <>
      <div className="card-row">
        {cards.map((card, i) => (
          <PlayingCard
            key={i}
            card={card}
            small={small}
            onClick={() => setIndex(i)}
            label={title + " " + (i + 1)}
          />
        ))}
      </div>
      {index !== null && (
        <div className="overlay" onClick={() => setIndex(null)}>
          <div
            role="dialog"
            aria-modal="true"
            aria-label="扑克牌选择器"
            className="sheet"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="sheet-head">
              <div>
                <h2>选择{title}</h2>
                <p>
                  第 {index + 1} 张 / {cards.length}
                </p>
              </div>
              <button
                className="icon-button"
                aria-label="关闭"
                onClick={() => setIndex(null)}
              >
                <X />
              </button>
            </div>
            <div className="picker-tabs">
              {cards.map((c, i) => (
                <button
                  key={i}
                  className={i === index ? "selected" : ""}
                  onClick={() => setIndex(i)}
                >
                  {" "}
                  {i + 1} · {c === null ? "空" : RANKS[c % 13] + SUITS[suit(c)]}
                </button>
              ))}
            </div>
            <div className="picker-grid">
              {[0, 1, 2, 3].map((s) => (
                <div className="picker-suit" key={s}>
                  <span className={s % 2 ? "suit-red" : ""}>{SUITS[s]}</span>
                  <div className="picker-ranks">
                    {DECK.filter((c) => suit(c) === s)
                      .reverse()
                      .map((c) => (
                        <button
                          key={c}
                          aria-label={RANKS[c % 13] + SUITS[s]}
                          className={
                            (s % 2 ? "red " : "") +
                            (cards[index] === c ? " selected" : "")
                          }
                          disabled={used.includes(c) && cards[index] !== c}
                          onClick={() => select(c)}
                        >
                          {RANKS[c % 13]}
                        </button>
                      ))}
                  </div>
                </div>
              ))}
            </div>
            <button className="secondary wide" onClick={() => select(null)}>
              <Delete size={17} />
              清除这张牌
            </button>
          </div>
        </div>
      )}
    </>
  );
}
