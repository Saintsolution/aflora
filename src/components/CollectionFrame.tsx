import { navigateTo } from '../utils/navigation';
import { type Universe } from '../data/content';

type CollectionFrameProps = {
  universe: Universe;
  index: number;
};

export function CollectionFrame({
  universe,
  index,
}: CollectionFrameProps) {
  const isAdditionalCollection = universe.id === 'casa' || universe.id === 'fe';
  const target = `/colecoes?${isAdditionalCollection ? 'colecao' : 'elemento'}=${universe.id}`;
  return (
    <a
      href={target}
      onClick={(event) => {
        if (
          event.button !== 0 ||
          event.metaKey ||
          event.ctrlKey ||
          event.shiftKey ||
          event.altKey
        ) {
          return;
        }

        event.preventDefault();
        navigateTo(target);
      }}
      aria-label={`Ver coleção ${universe.name}`}
      className="collection-frame"
      style={{
        backgroundImage: `
          ${isAdditionalCollection ? 'linear-gradient(rgba(0,0,0,.2), rgba(0,0,0,.2)),' : ''}
          linear-gradient(
            180deg,
            rgba(33,44,26,.05),
            rgba(33,44,26,.78)
          ),
          url(${universe.image})
        `,
      }}
    >
      <div className="frame-top">
        <span>coleção</span>
        <span>
          0{index + 1}
        </span>
      </div>

      <div className="frame-copy">
        <h3>{universe.name}</h3>

        <p>{universe.description}</p>
      </div>
    </a>
  );
}
