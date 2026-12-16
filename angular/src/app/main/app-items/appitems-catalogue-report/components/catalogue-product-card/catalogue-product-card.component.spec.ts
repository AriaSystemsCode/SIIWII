import { ComponentFixture, TestBed } from '@angular/core/testing';

import { CatalogueProductCardComponent } from './catalogue-product-card.component';

describe('CatalogueProductCardComponent', () => {
  let component: CatalogueProductCardComponent;
  let fixture: ComponentFixture<CatalogueProductCardComponent>;

  beforeEach(() => {
    TestBed.configureTestingModule({
      declarations: [CatalogueProductCardComponent]
    });
    fixture = TestBed.createComponent(CatalogueProductCardComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
