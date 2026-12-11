import { CollectionFrame } from './CollectionFrame';
import {
  universes,
} from '../data/content';

const homeCollections = [
  ...universes,
  { id: 'casa', name: 'Casa', description: 'A natureza encontra um lugar para ficar.', mood: '', image: '/assets/images/universe/casa.png', accent: '' },
  { id: 'fe', name: 'Fé', description: 'O que você acredita também pode florescer.', mood: '', image: '/assets/images/universe/fe.png', accent: '' },
];

type UniversesProps = {
  compact?: boolean;
};

export function Universes({
  compact = false,
}: UniversesProps) {
  return (
    <section
      className={`universes section-sand ${
        compact ? 'universes-compact' : ''
      }`}
      id="Elementos"
    >
      <div className="universes-intro">
        

        <h2>
          Encontre a coleção
          <br />
          <em>que fala de você.</em>
        </h2>

        <p>
          Não é sobre escolher uma categoria.
          É sobre reconhecer uma sensação.
        </p>
      </div>

      <div className="universe-grid">
        {homeCollections.map((universe, index) => (
          <CollectionFrame
            key={universe.id}
            universe={universe}
            index={index}
          />
        ))}
        <div className="universe-stories">
          <div>
            <h3>A natureza encontra um lugar para ficar.</h3>
            <p>Objetos decorativos que levam a delicadeza da flora para dentro da sua casa. Matérias, formas e texturas se encontram em criações artesanais feitas uma a uma, onde cada detalhe tem seu encanto.</p>
          </div>
          <div>
            <h3>O que você acredita também pode florescer.</h3>
            <p>Símbolos, intenções e histórias ganham forma em peças feitas à mão. Uma coleção que acolhe diferentes religiões, caminhos espirituais e expressões do esoterismo, com delicadeza e respeito ao que é sagrado para cada um.</p>
          </div>
        </div>
      </div>
    </section>
  );
}
